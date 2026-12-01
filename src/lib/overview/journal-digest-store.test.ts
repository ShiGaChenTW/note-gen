// Fork（almanac ALMNC-113.2）：今日誌整理的 refresh——打開（load）只讀快取、去抖觸發時快取已涵蓋就不重跑、
// 手動「重新整理」一定重跑、別台同步來的同一句提案不重複送、結果只寫本機快取（不寫筆記）。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DIGEST_CACHE_KEY, readDigestCache, writeDigestCache } from './journal-digest-cache'
import { digestCollectId, type DigestEntry } from './journal-digest'

const PATH = 'Daily/2026-12-01.md'
const JOURNAL = '# 2026-12-01\n\n早上對了報價單。\n\n要記得回覆合約修改。\n'
const io = vi.hoisted(() => ({
  mtime: 1000,
  model: true as boolean,
  ask: vi.fn(async () => JSON.stringify({ happened: ['對了報價單。', '寫了日誌。', '開了會。'], pending: [], tasks: ['回覆合約修改'] })),
  readNote: vi.fn(async () => JOURNAL as string | null),
  addProposals: vi.fn(async () => {}),
  collectItems: [] as { id: string, proposals: { title: string }[] }[],
  waitIndex: vi.fn(async () => {}),
}))

vi.mock('@/stores/setting', () => ({ default: { getState: () => ({ workspacePath: '/vault' }) } }))
vi.mock('@/stores/daily-settings', () => ({ default: { getState: () => ({ dailyFolder: 'Daily', dailyPattern: 'YYYY-MM-DD', initSettings: async () => {} }) } }))
vi.mock('@/stores/vault-index', () => ({
  default: { getState: () => ({ notes: io.mtime ? new Map([[PATH, { mtime: io.mtime }]]) : new Map() }) },
  waitForVaultIndexSettled: io.waitIndex,
}))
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
  io.mtime = 1000
  io.model = true
  io.collectItems = []
  io.ask.mockClear()
  io.readNote.mockClear()
  io.addProposals.mockClear()
  io.waitIndex.mockReset().mockImplementation(async () => {})
  useJournalDigestStore.setState({ workspace: '', date: '', entry: null, running: false })
})

function cached(entry: Partial<DigestEntry> = {}): DigestEntry {
  return { kind: 'ok', date: '2026-12-01', path: PATH, journalMtime: 1000, at: 1, commander: 'Mia', happened: ['舊的'], pending: [], ...entry } as DigestEntry
}

describe('journal digest store', () => {
  it('load（打開總覽）只讀本機快取，不呼叫模型', () => {
    writeDigestCache({ workspace: '/vault', date: '2026-12-01', entry: cached(), sent: [] })
    useJournalDigestStore.getState().load('/vault', '2026-12-01')
    expect(useJournalDigestStore.getState().entry).toMatchObject({ happened: ['舊的'] })
    expect(io.ask).not.toHaveBeenCalled()
    expect(io.readNote).not.toHaveBeenCalled()
  })

  it('去抖觸發：快取已涵蓋目前日誌版本就不重跑；日誌比較新才重跑', async () => {
    writeDigestCache({ workspace: '/vault', date: '2026-12-01', entry: cached(), sent: [] })
    await useJournalDigestStore.getState().refresh({ labels, auto: true })
    expect(io.ask).not.toHaveBeenCalled()

    io.mtime = 2000
    await useJournalDigestStore.getState().refresh({ labels, auto: true })
    expect(io.ask).toHaveBeenCalledOnce()
    expect(useJournalDigestStore.getState().entry).toMatchObject({ kind: 'ok', journalMtime: 2000, commander: 'Mia' })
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

  it('ALMNC-117：啟動後索引還在掃就按重新整理，等索引掃完再記日誌版本，不會一整理完就標「有新內容」', async () => {
    io.mtime = 0
    io.waitIndex.mockImplementation(async () => { io.mtime = 1000 })
    await useJournalDigestStore.getState().refresh({ labels })
    expect(io.waitIndex).toHaveBeenCalled()
    expect(useJournalDigestStore.getState().entry).toMatchObject({ kind: 'ok', journalMtime: 1000 })
  })

  it('同一時間只跑一次', async () => {
    const first = useJournalDigestStore.getState().refresh({ labels })
    const second = useJournalDigestStore.getState().refresh({ labels })
    expect(second).toBe(first)
    await first
    expect(io.ask).toHaveBeenCalledOnce()
  })
})
