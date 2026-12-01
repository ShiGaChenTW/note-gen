// Fork（almanac ALMNC-113.2）：今日誌整理——回覆解析（3～5 條、兩組）、失敗退回最後 3 段原文、快取失效（有新內容）、
// 像任務的句子送提案卡且同一句不重複、存檔後 2 分鐘去抖。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createSaveDebouncer, DIGEST_DEBOUNCE_MS, digestCollectId, digestFingerprint, isDigestStale, journalBody, lastParagraphs, newTaskSentences,
  parseDigestReply, runJournalDigest, sentenceKey, type DigestDeps, type DigestEntry,
} from './journal-digest'
import { DIGEST_CACHE_KEY, readDigestCache, writeDigestCache } from './journal-digest-cache'

const JOURNAL = [
  '---',
  'date: 2026-12-01',
  '---',
  '# 2026-12-01',
  '',
  '早上跟設計組對了報價單欄位。',
  '',
  '## 下午',
  '下午規格討論卡在權限要不要分兩層。',
  '要記得回覆合約修改。',
  '',
  '- [ ] 交 Q4 預算表初稿',
  '',
  '晚上把週報素材整理了一半。',
].join('\n')

const REPLY = JSON.stringify({
  happened: ['跟設計組對了報價單欄位。', '把週報素材整理了一半。'],
  pending: ['權限要不要分兩層還沒定。'],
  tasks: ['回覆合約修改', '交 Q4 預算表初稿'],
})

function fakeDeps(overrides: Partial<DigestDeps> = {}) {
  const saved: DigestEntry[] = []
  const submitted: { id: string, title: string }[] = []
  const sent = new Set<string>()
  const deps: DigestDeps = {
    date: '2026-12-01',
    path: 'Daily/2026-12-01.md',
    readJournal: async () => JOURNAL,
    hasModel: async () => true,
    ask: vi.fn(async () => REPLY),
    commander: async () => ({ id: 'agent-c', name: 'Mia' }),
    sentKeys: () => new Set(sent),
    markSent: keys => { for (const key of keys) sent.add(key) },
    submitTask: vi.fn(async (id, proposal) => { submitted.push({ id, title: proposal.title }) }),
    save: entry => { saved.push(entry) },
    now: () => 5000,
    ...overrides,
  }
  return { deps, saved, submitted, sent }
}

describe('日誌內文', () => {
  it('去掉 frontmatter 與標題後才算有內容；只有範本為空', () => {
    expect(journalBody('---\ndate: x\n---\n# 2026-12-01\n\n## 下午\n')).toBe('')
    expect(journalBody(null)).toBe('')
    expect(journalBody(JOURNAL)).toContain('早上跟設計組')
  })

  it('最後 3 段原文：空行與標題分段', () => {
    expect(lastParagraphs(JOURNAL)).toEqual([
      '下午規格討論卡在權限要不要分兩層。\n要記得回覆合約修改。',
      '- [ ] 交 Q4 預算表初稿',
      '晚上把週報素材整理了一半。',
    ])
  })
})

describe('parseDigestReply', () => {
  it('讀 ```json 包起來的回覆，每條只留第一行一句', () => {
    const reply = parseDigestReply('```json\n{"happened":["- 一\\n多的第二行","二"],"pending":["三"],"tasks":[]}\n```')
    expect(reply).toEqual({ happened: ['一', '二'], pending: ['三'], tasks: [] })
  })

  it('兩組合計最多 5 條：卡住的事有的話至少留 2 條', () => {
    const reply = parseDigestReply(JSON.stringify({ happened: ['a', 'b', 'c', 'd', 'e', 'f'], pending: ['p1', 'p2', 'p3'] }))
    expect(reply.happened).toEqual(['a', 'b', 'c'])
    expect(reply.pending).toEqual(['p1', 'p2'])
    const onlyHappened = parseDigestReply(JSON.stringify({ happened: ['a', 'b', 'c', 'd', 'e', 'f'], pending: [] }))
    expect(onlyHappened.happened).toHaveLength(5)
  })

  it('讀不懂或一條都沒有就丟錯', () => {
    expect(() => parseDigestReply('抱歉')).toThrow()
    expect(() => parseDigestReply('{"happened":[],"pending":[]}')).toThrow()
  })
})

describe('runJournalDigest', () => {
  it('整理成功：存本機快取，標整理者（本名）與時間；只送日誌裡的內容給模型', async () => {
    const { deps, saved } = fakeDeps()
    const outcome = await runJournalDigest(deps)
    expect(outcome.kind).toBe('ok')
    expect(saved).toEqual([{
      kind: 'ok', date: '2026-12-01', path: 'Daily/2026-12-01.md', fingerprint: digestFingerprint(JOURNAL), at: 5000, commander: 'Mia',
      happened: ['跟設計組對了報價單欄位。', '把週報素材整理了一半。'], pending: ['權限要不要分兩層還沒定。'],
    }])
    const prompt = vi.mocked(deps.ask).mock.calls[0][0]
    expect(prompt).toContain('早上跟設計組對了報價單欄位。')
    expect(prompt).not.toContain('date: 2026-12-01')
  })

  it('沒設定模型：不呼叫模型，存成 noModel（畫面退回原文）', async () => {
    const { deps, saved } = fakeDeps({ hasModel: async () => false })
    const outcome = await runJournalDigest(deps)
    expect(outcome.kind).toBe('error')
    expect(deps.ask).not.toHaveBeenCalled()
    expect(saved[0]).toMatchObject({ kind: 'error', reason: 'noModel' })
    expect(deps.submitTask).not.toHaveBeenCalled()
  })

  it('呼叫失敗或回覆讀不懂：存成 failed，不送提案', async () => {
    const { deps, saved } = fakeDeps({ ask: vi.fn(async () => { throw new Error('timeout') }) })
    await runJournalDigest(deps)
    expect(saved[0]).toMatchObject({ kind: 'error', reason: 'failed' })
    const garbled = fakeDeps({ ask: vi.fn(async () => '今天很忙') })
    await runJournalDigest(garbled.deps)
    expect(garbled.saved[0]).toMatchObject({ kind: 'error', reason: 'failed' })
    expect(garbled.deps.submitTask).not.toHaveBeenCalled()
  })

  it('當天沒有日誌（或只有範本）：不呼叫模型、不動快取', async () => {
    const { deps, saved } = fakeDeps({ readJournal: async () => '# 2026-12-01\n' })
    expect(await runJournalDigest(deps)).toEqual({ kind: 'empty' })
    expect(deps.ask).not.toHaveBeenCalled()
    expect(saved).toEqual([])
  })

  it('像任務的句子送成工作台提案卡（任務、今天到期、指揮官起草）；已寫成任務列的不送', async () => {
    const { deps, submitted } = fakeDeps()
    const outcome = await runJournalDigest(deps)
    expect(outcome.kind === 'ok' && outcome.sentTasks).toEqual(['回覆合約修改'])
    expect(submitted).toEqual([{ id: digestCollectId('2026-12-01', '回覆合約修改'), title: '回覆合約修改' }])
    expect(vi.mocked(deps.submitTask).mock.calls[0][1]).toMatchObject({
      kind: 'task', due: '2026-12-01', drafter: { role: 'commander', agentId: 'agent-c' },
    })
  })

  it('同一句不重複送：第二次整理（標點、空白不同）不再送；條列本身不建立任務', async () => {
    const { deps, submitted } = fakeDeps()
    await runJournalDigest(deps)
    deps.ask = vi.fn(async () => JSON.stringify({ happened: ['一', '二', '三'], pending: [], tasks: [' 回覆合約修改。', '準備簡報'] }))
    await runJournalDigest(deps)
    expect(submitted.map(item => item.title)).toEqual(['回覆合約修改', '準備簡報'])
    // 條列（happened／pending）沒有一條被送成任務
    expect(submitted.map(item => item.title)).not.toContain('一')
  })

  it('newTaskSentences：同一次回覆裡重複的只留一句', () => {
    expect(newTaskSentences(['回覆A', '回覆A。', '回覆B'], new Set([sentenceKey('回覆B')]), '')).toEqual(['回覆A'])
  })
})

describe('快取失效：有新內容', () => {
  const ok: DigestEntry = { kind: 'ok', date: '2026-12-01', path: 'p', fingerprint: digestFingerprint(JOURNAL), at: 2000, commander: 'Mia', happened: ['a'], pending: [] }

  it('ALMNC-117：比日誌正文，不比修改時間；正文不一樣才標「有新內容」', () => {
    expect(isDigestStale(ok, JOURNAL)).toBe(false)
    expect(isDigestStale(ok, `${JOURNAL}\n\n傍晚又開了一次會。`)).toBe(true)
    expect(isDigestStale(null, 'x')).toBe(false)
    expect(isDigestStale({ ...ok, kind: 'error', reason: 'failed' } as DigestEntry, 'x')).toBe(false)
    // 讀不到日誌、舊快取沒有指紋：不確定就不標
    expect(isDigestStale(ok, null)).toBe(false)
    expect(isDigestStale({ ...ok, fingerprint: undefined }, 'x')).toBe(false)
  })

  it('ALMNC-117：frontmatter、標題、空白列、任務完成狀態（[x] 與 ✅ 日期）不算新內容', () => {
    const base = '# 2026-12-01\n\n- [ ] 回覆設計組 📅 2026-12-01\n\n早上對了報價單。\n'
    const fp = digestFingerprint(base)
    expect(digestFingerprint(`---\nid: N-1\n---\n${base}\n\n## 晚上\n`)).toBe(fp)
    expect(digestFingerprint(base.replace('- [ ] 回覆設計組 📅 2026-12-01', '- [x] 回覆設計組 📅 2026-12-01 ✅ 2026-12-01'))).toBe(fp)
    expect(digestFingerprint(base.replace('回覆設計組', '回覆財務'))).not.toBe(fp)
    expect(digestFingerprint(base.replace('早上對了報價單。', '早上對了合約。'))).not.toBe(fp)
  })

  it('本機快取只認這個工作區的今天；換天或換工作區當作沒有', () => {
    const store = new Map<string, string>()
    const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value) } }
    writeDigestCache({ workspace: '/vault', date: '2026-12-01', entry: ok, sent: ['abc'] }, storage)
    expect(store.has(DIGEST_CACHE_KEY)).toBe(true)
    expect(readDigestCache('/vault', '2026-12-01', storage)).toMatchObject({ entry: ok, sent: ['abc'] })
    expect(readDigestCache('/vault', '2026-12-02', storage)).toMatchObject({ entry: null, sent: [] })
    expect(readDigestCache('/other', '2026-12-01', storage).entry).toBeNull()
    store.set(DIGEST_CACHE_KEY, '{壞掉')
    expect(readDigestCache('/vault', '2026-12-01', storage).entry).toBeNull()
  })
})

describe('createSaveDebouncer：存檔後 2 分鐘沒再改才整理', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('停滿 2 分鐘跑一次；中間再存檔就重新計時', () => {
    const run = vi.fn()
    const debouncer = createSaveDebouncer(run)
    debouncer.notify()
    vi.advanceTimersByTime(DIGEST_DEBOUNCE_MS - 1)
    expect(run).not.toHaveBeenCalled()
    debouncer.notify()
    vi.advanceTimersByTime(DIGEST_DEBOUNCE_MS - 1)
    expect(run).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(run).toHaveBeenCalledOnce()
  })

  it('cancel 之後不跑', () => {
    const run = vi.fn()
    const debouncer = createSaveDebouncer(run)
    debouncer.notify()
    debouncer.cancel()
    vi.advanceTimersByTime(DIGEST_DEBOUNCE_MS * 2)
    expect(run).not.toHaveBeenCalled()
  })
})
