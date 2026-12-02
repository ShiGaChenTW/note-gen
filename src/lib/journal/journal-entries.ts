// Fork（almanac ALMNC-119.3）：日誌頁的清單資料。從筆記庫索引挑出日誌筆記（沿用每日筆記的資料夾與檔名格式），
// 依日期新→舊排好，附上一行摘要與待辦完成數。純函式，不碰 store 與檔案。
import type { IndexedNote } from '@/lib/vault-index/index-note'
import { parseDailyNotePath, toDateKey } from '@/lib/daily/format'

export interface JournalEntry {
  path: string
  date: Date
  /** `YYYY-MM-DD` */
  key: string
  /** 一行摘要：frontmatter 的 summary；沒有就用待辦與小標題串起來。 */
  preview: string
  tasksDone: number
  tasksTotal: number
}

const PREVIEW_PARTS = 3

/** 日誌摘要：先用 frontmatter 的 summary，否則取前幾個待辦與小標題（跳過和日期同名的標題）。 */
export function journalPreview(note: Pick<IndexedNote, 'frontmatter' | 'tasks' | 'headings'>, key: string): string {
  const summary = note.frontmatter?.summary
  if (typeof summary === 'string' && summary.trim()) return summary.trim()
  const parts: string[] = []
  for (const task of note.tasks) {
    const title = task.title.trim()
    if (title) parts.push(title)
    if (parts.length >= PREVIEW_PARTS) break
  }
  if (parts.length < PREVIEW_PARTS) {
    for (const heading of note.headings) {
      const text = heading.text.trim()
      if (!text || text === key || text.replace(/-/g, '') === key.replace(/-/g, '')) continue
      parts.push(text)
      if (parts.length >= PREVIEW_PARTS) break
    }
  }
  return parts.join('；')
}

export function buildJournalEntries(notes: Iterable<IndexedNote>, folder: string, pattern: string): JournalEntry[] {
  const entries: JournalEntry[] = []
  for (const note of notes) {
    const date = parseDailyNotePath(note.path, folder, pattern)
    if (!date) continue
    const key = toDateKey(date)
    entries.push({
      path: note.path,
      date,
      key,
      preview: journalPreview(note, key),
      tasksDone: note.tasks.filter(task => task.done).length,
      tasksTotal: note.tasks.length,
    })
  }
  // 新→舊；同一天（大小寫不同的副檔名之類）照路徑排，結果穩定
  return entries.sort((a, b) => (a.key === b.key ? a.path.localeCompare(b.path) : a.key < b.key ? 1 : -1))
}

/** 清單上的相對日期：今天、昨天，其他回 null 由畫面顯示月／日。 */
export function relativeDay(date: Date, now: Date): 'today' | 'yesterday' | null {
  const key = toDateKey(date)
  if (key === toDateKey(now)) return 'today'
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  return key === toDateKey(yesterday) ? 'yesterday' : null
}
