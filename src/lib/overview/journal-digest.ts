// Fork（almanac ALMNC-113.2）：今日誌整理——指揮官把當天日誌筆記讀過後整理成 3～5 條短句，
// 分「發生了什麼」與「卡住或還沒定的事」（2026-12-01 定）。
// - 只讀當天的日誌筆記，不讀資料源與其他筆記。
// - 結果只存本機快取（journal-digest-cache.ts），不寫回任何筆記、不走提案。
// - 日誌裡像任務的句子另外送成工作台提案卡（走既有的收集提案），同一句不重複送；總覽上的條列本身不建立任務。
// - 沒設定模型或呼叫失敗：畫面退回日誌最後 3 段原文（lastParagraphs）並寫原因。
// 這個檔案只放純函式與用依賴注入的流程（runJournalDigest），I/O 由 journal-digest-store.ts 提供。
import type { Proposal } from '@/lib/collect/types'

/** 日誌存檔後停多久沒再改才重新整理。 */
export const DIGEST_DEBOUNCE_MS = 2 * 60_000
export const DIGEST_MIN_ITEMS = 3
export const DIGEST_MAX_ITEMS = 5
/** 失敗退回時顯示日誌最後幾段原文。 */
export const FALLBACK_PARAGRAPHS = 3
/** 送工作台的收集項目 id 前綴；後面接日期與句子的雜湊，同一句同一天只會有一個項目。 */
export const DIGEST_COLLECT_PREFIX = 'journal-digest:'

export type DigestFailure = 'noModel' | 'failed'

interface DigestBase {
  /** YYYY-MM-DD */
  date: string
  /** 整理的日誌筆記路徑（vault 相對）。 */
  path: string
  /**
   * 整理當下日誌正文的指紋（digestFingerprint）；之後正文不一樣就標「有新內容」（ALMNC-117：比內容，不比修改時間）。
   * 舊版快取只有 journalMtime、沒有這欄：當成「不確定」，不標，下次整理後補上。
   */
  fingerprint?: string
  /** 整理（或失敗）的時間（ms）。 */
  at: number
}

export interface DigestSuccess extends DigestBase {
  kind: 'ok'
  /** 指揮官的本名（整理當下的；沒有設定指揮官為空字串）。 */
  commander: string
  happened: string[]
  pending: string[]
}

export interface DigestError extends DigestBase {
  kind: 'error'
  reason: DigestFailure
}

export type DigestEntry = DigestSuccess | DigestError

// ---------- 日誌內文 ----------

const FRONTMATTER_RE = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/
const HEADING_RE = /^\s{0,3}#{1,6}\s/
const TASK_RE = /^\s*[-*+]\s+\[[ xX/-]\]\s+(.*)$/

/** 去掉 frontmatter、標題列與空白列後的日誌內文；只剩範本（標題）時為空字串。 */
export function journalBody(content: string | null | undefined): string {
  if (!content) return ''
  return content.replace(FRONTMATTER_RE, '')
    .split(/\r?\n/)
    .filter(line => line.trim() && !HEADING_RE.test(line))
    .join('\n')
    .trim()
}

/** 日誌最後 n 段原文（空行分段；標題列與 frontmatter 不算）。 */
export function lastParagraphs(content: string | null | undefined, count = FALLBACK_PARAGRAPHS): string[] {
  if (!content) return []
  const paragraphs: string[] = []
  let current: string[] = []
  const flush = () => {
    if (current.length) paragraphs.push(current.join('\n'))
    current = []
  }
  for (const line of content.replace(FRONTMATTER_RE, '').split(/\r?\n/)) {
    if (!line.trim() || HEADING_RE.test(line)) flush()
    else current.push(line.trimEnd())
  }
  flush()
  return paragraphs.slice(-count)
}

/** 日誌裡已經寫成任務列（- [ ] …）的標題；這些已經是任務，不再送提案。 */
export function journalTaskTitles(content: string): string[] {
  return content.split(/\r?\n/).flatMap(line => {
    const match = TASK_RE.exec(line)
    return match ? [match[1]] : []
  })
}

// ---------- 句子比對 ----------

/** 比對「同一句」用：去掉前後空白、項目符號、結尾標點，大小寫與連續空白不計。 */
export function normalizeSentence(text: string): string {
  return text.replace(/^\s*(?:[-*+•]|\d+[.)、])\s*/u, '')
    .replace(/[\s。．.！!？?；;，,、]+$/u, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/** 句子的穩定雜湊（FNV-1a 32 位元，十六進位）。 */
function fnv1a(text: string): string {
  let hash = 0x811C9DC5
  for (const char of text) {
    hash ^= char.codePointAt(0)!
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

export function sentenceKey(text: string): string {
  return fnv1a(normalizeSentence(text))
}

const DONE_MARK_RE = /\s*✅️?\s*\d{4}-\d{2}-\d{2}/gu
const TASK_BOX_RE = /^(\s*[-*+]\s+)\[[xX]\]/

/**
 * 日誌正文的指紋，判斷「有新內容」用（ALMNC-117）。正文同 journalBody（frontmatter、標題、空白列不算），
 * 另外不算任務的完成狀態：勾完成（[x] 與 ✅ 日期）不是今日誌整理要整理的內容。
 */
export function digestFingerprint(content: string | null | undefined): string {
  const body = journalBody(content)
    .split('\n')
    .map(line => (TASK_RE.test(line) ? line.replace(TASK_BOX_RE, '$1[ ]').replace(DONE_MARK_RE, '') : line).trimEnd())
    .join('\n')
  return fnv1a(body)
}

export function digestCollectId(date: string, sentence: string): string {
  return `${DIGEST_COLLECT_PREFIX}${date}:${sentenceKey(sentence)}`
}

// ---------- 提示詞與回覆 ----------

export function buildDigestPrompt(journal: string): string {
  return [
    '你是 Scott 的指揮官。下面是 Scott 今天的日誌筆記，只根據這篇日誌整理，不要加入日誌裡沒有的內容。',
    '',
    '請整理成 3～5 條短句，每條只寫一句，分成兩組：',
    '- happened：今天發生了什麼。',
    '- pending：卡住或還沒定的事（沒有就給空陣列）。',
    '兩組加起來 3～5 條；日誌很短時可以少於 3 條，但至少 1 條。',
    '',
    '另外找出日誌裡「像任務、還沒寫成任務列」的句子放進 tasks：寫成一句可以執行的待辦，例如「回覆設計組的報價」。',
    '已經寫成「- [ ]」任務列的不要放；沒有就給空陣列。',
    '',
    '用日誌使用的語言回覆，只輸出 JSON，不要其他文字：',
    '{"happened": ["…"], "pending": ["…"], "tasks": ["…"]}',
    '',
    '--- 日誌開始 ---',
    journal,
    '--- 日誌結束 ---',
  ].join('\n')
}

export interface DigestReply {
  happened: string[]
  pending: string[]
  tasks: string[]
}

/** 每條只留一句：取第一行、去掉項目符號與前後空白。 */
function oneSentence(value: unknown): string {
  if (typeof value !== 'string') return ''
  const line = value.split(/\r?\n/).map(part => part.trim()).find(Boolean) ?? ''
  return line.replace(/^\s*(?:[-*+•]|\d+[.)、])\s*/u, '').trim()
}

function sentences(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  return value.map(oneSentence).filter(text => {
    const key = normalizeSentence(text)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * 讀指揮官的回覆（可以包在 ```json 裡）。兩組合計最多 5 條：卡住的事至少留 2 條（有的話），其餘給發生了什麼。
 * 讀不懂或一條都沒有時丟錯（呼叫端當成整理失敗）。
 */
export function parseDigestReply(reply: string): DigestReply {
  const start = reply.indexOf('{')
  const end = reply.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('digest reply is not JSON')
  const raw = JSON.parse(reply.slice(start, end + 1)) as Record<string, unknown>
  const happenedAll = sentences(raw.happened)
  const pendingAll = sentences(raw.pending)
  const pendingFirst = Math.min(pendingAll.length, 2)
  const happened = happenedAll.slice(0, DIGEST_MAX_ITEMS - pendingFirst)
  const pending = pendingAll.slice(0, DIGEST_MAX_ITEMS - happened.length)
  if (happened.length + pending.length === 0) throw new Error('digest reply is empty')
  return { happened, pending, tasks: sentences(raw.tasks) }
}

// ---------- 整條流程 ----------

/** 沒設定模型（呼叫前就知道）。 */
export class DigestNoModelError extends Error {
  constructor() {
    super('AI model not configured')
    this.name = 'DigestNoModelError'
  }
}

export interface DigestCommander {
  id?: string
  /** 本名；沒有設定指揮官為空字串。 */
  name: string
}

export interface DigestDeps {
  date: string
  path: string
  /** 當天的日誌筆記全文；沒有檔案為 null。 */
  readJournal: () => Promise<string | null>
  /** 有沒有可用的模型。 */
  hasModel: () => Promise<boolean>
  ask: (prompt: string) => Promise<string>
  commander: () => Promise<DigestCommander>
  /** 今天已經送過的任務句（sentenceKey），含別台同步來的收集項目。 */
  sentKeys: () => Set<string>
  /** 記下這次送出的句子（sentenceKey）。 */
  markSent: (keys: readonly string[]) => void
  /** 把一句像任務的話送成工作台提案卡（收集項目 id 固定，同一句不會有兩個項目）。 */
  submitTask: (id: string, proposal: Proposal, commander: DigestCommander) => Promise<void>
  save: (entry: DigestEntry) => void
  now: () => number
}

export type DigestOutcome =
  | { kind: 'empty' }
  | { kind: 'ok', entry: DigestSuccess, sentTasks: string[] }
  | { kind: 'error', entry: DigestError }

/** 像任務的句子裡，今天還沒送過、也還沒寫成任務列的。同一次回覆裡重複的句子只留一句。 */
export function newTaskSentences(tasks: readonly string[], sent: ReadonlySet<string>, journal: string): string[] {
  const existing = new Set(journalTaskTitles(journal).map(sentenceKey))
  const seen = new Set<string>()
  return tasks.filter(task => {
    const key = sentenceKey(task)
    if (sent.has(key) || existing.has(key) || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * 讀當天日誌 → 指揮官整理 → 存本機快取；像任務的句子送工作台提案卡（同一句不重複）。
 * 沒有日誌（或只有範本）回傳 empty、不動快取。沒設定模型或呼叫失敗存成 error（畫面退回最後 3 段原文）。
 */
export async function runJournalDigest(deps: DigestDeps): Promise<DigestOutcome> {
  const content = await deps.readJournal()
  const body = journalBody(content)
  if (!body) return { kind: 'empty' }
  const base = { date: deps.date, path: deps.path, fingerprint: digestFingerprint(content) }

  let reply: DigestReply
  let commander: DigestCommander
  try {
    if (!(await deps.hasModel())) throw new DigestNoModelError()
    commander = await deps.commander()
    reply = parseDigestReply(await deps.ask(buildDigestPrompt(body)))
  } catch (error) {
    const entry: DigestError = { ...base, kind: 'error', reason: error instanceof DigestNoModelError ? 'noModel' : 'failed', at: deps.now() }
    deps.save(entry)
    return { kind: 'error', entry }
  }

  const entry: DigestSuccess = { ...base, kind: 'ok', at: deps.now(), commander: commander.name, happened: reply.happened, pending: reply.pending }
  deps.save(entry)

  const fresh = newTaskSentences(reply.tasks, deps.sentKeys(), content ?? '')
  const sent: string[] = []
  for (const task of fresh) {
    try {
      await deps.submitTask(digestCollectId(deps.date, task), {
        id: '1', kind: 'task', title: task, body: '', due: deps.date, time: '', tags: [],
        drafter: { role: 'commander', ...(commander.id ? { agentId: commander.id } : {}) },
      }, commander)
      sent.push(task)
    } catch (error) {
      console.warn('[journal-digest] task proposal not sent', error)
    }
  }
  if (sent.length) deps.markSent(sent.map(sentenceKey))
  return { kind: 'ok', entry, sentTasks: sent }
}

/** 日誌正文和整理時不一樣：標「有新內容」。讀不到日誌、或舊快取沒有指紋時不標。 */
export function isDigestStale(entry: DigestEntry | null | undefined, content: string | null | undefined): boolean {
  if (!entry || entry.kind !== 'ok' || !entry.fingerprint || content == null) return false
  return digestFingerprint(content) !== entry.fingerprint
}

// ---------- 去抖 ----------

export interface SaveDebouncer {
  /** 日誌存檔了：重新計時。 */
  notify: () => void
  cancel: () => void
}

/** 每次 notify 都重新計時，停 delay 毫秒沒有再 notify 才 run 一次。 */
export function createSaveDebouncer(run: () => void, delay = DIGEST_DEBOUNCE_MS): SaveDebouncer {
  let timer: ReturnType<typeof setTimeout> | undefined
  const cancel = () => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }
  return {
    notify: () => {
      cancel()
      timer = setTimeout(() => {
        timer = undefined
        run()
      }, delay)
    },
    cancel,
  }
}
