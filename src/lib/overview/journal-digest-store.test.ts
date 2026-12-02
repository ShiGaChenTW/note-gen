// Fork（almanac ALMNC-113.2）：今日誌整理的 refresh——打開（load）只讀快取、去抖觸發時快取已涵蓋就不重跑、
// 手動「重新整理」一定重跑、別台同步來的同一句提案不重複送、結果只寫本機快取（不寫筆記）。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DIGEST_CACHE_KEY, readDigestCache, writeDigestCache } from './journal-digest-cache'
import { digestCollectId, digestFingerprint, type DigestEntry } from './journal-digest'

const PATH = 'Daily/2026-12-01.md'
const JOURNAL = '# 2026-12-01\n\n早上對了報價單。\n\n要記得回覆合約修改。\n'
const io = vi.hoisted(() => ({
  model: true as boolean,
  ask: vi.fn(async () => JSON.stringify({ happened: ['對了報價單。', '寫了日誌。', '開了會。'], pending: [], tasks: ['回覆合約修改'] })),
  readNote: vi.fn(async () => JOURNAL as string | null),
  addProposals: vi.fn(async () => {}),
  collectItems: [] as { id: string, proposals: { title: string }[] }[],
}))

vi.mock('@/stores/setting', () => ({ default: { getState: () => ({ workspacePath: '/vault' }) } }))
vi.mock('@/stores/daily-settings', () => ({ default: { getState: () => ({ dailyFolder: 'Daily', dailyPattern: 'YYYY-MM-DD', initSettings: async () => {} }) } }))
vi.mock('@/stores/collect', () => ({
  default: { getState: () => ({ items: io.collectItems, hydrate: async () => {}, addProposals: io.addProposals }) },
}))
vi.mock('@/lib/daily/note-io', () => ({ readNote: io.readNote }))
vi.mock('@/lib/ai/utils', () => ({ getEditorAISettings: async () => (io.model ? { model: 'm' } : undefined) }))
vi.mock('@/lib/collect/ai', () => ({ askCollectModel: io.ask }))
vi.mock('@/db/agents', () => ({ listAgentSettings: async () => [{ id: 'c1', name: 'Mia', role: 'commander', enabled: true }] }))

// 本機快取用的 localStorage（unit 專案跑在 node，沒有 window）
const memory = new Map<string, string>()
vi.stubGlobal('window', {
  localStorage: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => { memory.set(key, value) },
    removeItem: (key: string) => { memory.delete(key) },
  },
})

const { default: useJournalDigestStore } = await import('./journal-digest-store')
const labels = { origin: (commander: { name: string }) => `${commander.name} · 指揮官 · 今日誌整理` }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 1, 14, 20))
  window.localStorage.removeItem(DIGEST_CACHE_KEY)
  io.model = true
  io.collectItems = []
  io.ask.mockClear()
  io.readNote.mockReset().mockImplementation(async () => JOURNAL)
  io.addProposals.mockClear()
  useJournalDigestStore.setState({ workspace: '', date: '', entry: null, running: false })
})

function cached(entry: Partial<DigestEntry> = {}): DigestEntry {
  return { kind: 'ok', date: '2026-12-01', path: PATH, fingerprint: digestFingerprint(JOURNAL), at: 1, commander: 'Mia', happened: ['舊的'], pending: [], ...entry } as DigestEntry
}

describe('journal digest store', () => {
  it('load（打開總覽）只讀本機快取，不呼叫模型', () => {
    writeDigestCache({ workspace: '/vault', date: '2026-12-01', entry: cached(), sent: [] })
    useJournalDigestStore.getState().load('/vault', '2026-12-01')
    expect(useJournalDigestStore.getState().entry).toMatchObject({ happened: ['舊的'] })
    expect(io.ask).not.toHaveBeenCalled()
    expect(io.readNote).not.toHaveBeenCalled()
  })

  it('去抖觸發：日誌正文和快取整理時一樣就不重跑；正文變了才重跑（ALMNC-117：比內容，不比修改時間）', async () => {
    writeDigestCache({ workspace: '/vault', date: '2026-12-01', entry: cached(), sent: [] })
    await useJournalDigestStore.getState().refresh({ labels, auto: true })
    expect(io.ask).not.toHaveBeenCalled()

    // 只改 frontmatter（例如補 id）：修改時間變了，正文沒變，不重跑
    io.readNote.mockResolvedValueOnce(`---\nid: N-1\n---\n${JOURNAL}`)
    await useJournalDigestStore.getState().refresh({ labels, auto: true })
    expect(io.ask).not.toHaveBeenCalled()

    const changed = `${JOURNAL}\n下午又開了一次會。\n`
    io.readNote.mockResolvedValue(changed)
    await useJournalDigestStore.getState().refresh({ labels, auto: true })
    expect(io.ask).toHaveBeenCalledOnce()
    expect(useJournalDigestStore.getState().entry).toMatchObject({ kind: 'ok', fingerprint: digestFingerprint(changed), commander: 'Mia' })
  })

  it('舊版快取沒有指紋：去抖觸發時重跑一次補上', async () => {
    writeDigestCache({ workspace: '/vault', date: '2026-12-01', entry: cached({ fingerprint: undefined }), sent: [] })
    await useJournalDigestStore.getState().refresh({ labels, auto: true })
    expect(io.ask).toHaveBeenCalledOnce()
  })

  it('手動重新整理一定重跑；結果寫進本機快取，像任務的句子送工作台（來自指揮官·今日誌整理）', async () => {
    writeDigestCache({ workspace: '/vault', date: '2026-12-01', entry: cached(), sent: [] })
    await useJournalDigestStore.getState().refresh({ labels })
    expect(io.ask).toHaveBeenCalledOnce()
    expect(readDigestCache('/vault', '2026-12-01').entry).toMatchObject({ happened: ['對了報價單。', '寫了日誌。', '開了會。'] })
    expect(io.addProposals).toHaveBeenCalledWith(
      digestCollectId('2026-12-01', '回覆合約修改'), 'Mia · 指揮官 · 今日誌整理', [expect.objectContaining({ kind: 'task', title: '回覆合約修改' })],
    )
    // 再按一次：同一句不重送
    await useJournalDigestStore.getState().refresh({ labels })
    expect(io.addProposals).toHaveBeenCalledOnce()
  })

  it('別台同步來的收集項目裡已有同一句：不重複送', async () => {
    io.collectItems = [{ id: digestCollectId('2026-12-01', '回覆合約修改'), proposals: [{ title: '回覆合約修改' }] }]
    await useJournalDigestStore.getState().refresh({ labels })
    expect(io.ask).toHaveBeenCalledOnce()
    expect(io.addProposals).not.toHaveBeenCalled()
  })

  it('沒設定模型：存成 noModel，不呼叫模型', async () => {
    io.model = false
    await useJournalDigestStore.getState().refresh({ labels })
    expect(io.ask).not.toHaveBeenCalled()
    expect(useJournalDigestStore.getState().entry).toMatchObject({ kind: 'error', reason: 'noModel' })
  })

  it('同一時間只跑一次', async () => {
    const first = useJournalDigestStore.getState().refresh({ labels })
    const second = useJournalDigestStore.getState().refresh({ labels })
    expect(second).toBe(first)
    await first
    expect(io.ask).toHaveBeenCalledOnce()
  })
})
