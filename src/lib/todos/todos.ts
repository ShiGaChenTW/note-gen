// Fork（almanac ALMNC-119.4）：待辦事項頁的資料組裝。純函式、無 I/O；now 由參數注入。
// 頁名叫「待辦事項」，資料上的名詞仍是「任務」。清單讀和總覽、行事曆、工作台同一份 vault 索引（selectAllTasks），
// 未完成任務數（openCount）就是側欄「待辦事項」徽章的數字（side bar：tasks.filter(task => !task.done).length）。
import { byDueTimePriority } from '@/lib/overview/overview'
import { dateKey, daysBetween } from '@/lib/today/today-model'
import type { TaskRef } from '@/lib/vault-index/index-core'

/** 「7 天內」：明天起算 7 天（和總覽任務區一致）。 */
export const TODO_WEEK_DAYS = 7
/** 顯示已完成時最多列幾筆（最近完成的在前），避免舊 vault 的幾千筆已完成任務拖慢畫面。 */
export const TODO_DONE_LIMIT = 100

export type TodoGroupId = 'overdue' | 'today' | 'week' | 'later' | 'none' | 'done'

export type TodoMeta =
  | { kind: 'overdue', days: number }
  | { kind: 'time', time: string }
  | { kind: 'date', date: string, time: string }
  | { kind: 'none' }

export interface TodoRow {
  key: string
  title: string
  done: boolean
  meta: TodoMeta
  /** 任務所在筆記的名稱（不含資料夾與副檔名）。 */
  source: string
  task: TaskRef
}

export interface TodoGroup {
  id: TodoGroupId
  items: TodoRow[]
  /** 超過上限沒列出的筆數（只有已完成組會有）。 */
  hidden: number
}

export interface TodoList {
  /** 只放有內容的組，順序固定：逾期、今天、7 天內、之後、沒有日期，（顯示已完成時）已完成。 */
  groups: TodoGroup[]
  /** 所有未完成任務數（不受搜尋影響）＝側欄徽章的數字。 */
  openCount: number
  /** 逾期任務數（不受搜尋影響）。 */
  overdueCount: number
  /** 目前列出的筆數（受搜尋、顯示已完成影響）。 */
  shown: number
}

const DONE_DATE_RE = /✅️?\s*(\d{4}-\d{2}-\d{2})/u

export function sourceName(path: string): string {
  return path.split('/').pop()?.replace(/\.md$/i, '') ?? path
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

function matches(task: TaskRef, needle: string): boolean {
  return !needle || task.title.toLowerCase().includes(needle) || sourceName(task.path).toLowerCase().includes(needle)
}

function row(task: TaskRef, meta: TodoMeta): TodoRow {
  return { key: `${task.path}:${task.line}`, title: task.title, done: task.done, meta, source: sourceName(task.path), task }
}

function byDoneDesc(a: TaskRef, b: TaskRef): number {
  const da = a.raw.match(DONE_DATE_RE)?.[1] ?? ''
  const db = b.raw.match(DONE_DATE_RE)?.[1] ?? ''
  if (da !== db) return da < db ? 1 : -1
  return byDueTimePriority(a, b)
}

/**
 * 全部任務分五組：逾期、今天、7 天內、之後、沒有日期；showDone 時另加「已完成」（最近完成的在前，最多 TODO_DONE_LIMIT 筆）。
 * query 比對任務標題與所在筆記名稱（不分大小寫），只影響列出的內容，不影響 openCount。
 */
export function buildTodoList(tasks: readonly TaskRef[], now: Date, options: { showDone?: boolean, query?: string } = {}): TodoList {
  const { showDone = false } = options
  const needle = (options.query ?? '').trim().toLowerCase()
  const today = dateKey(now)
  const weekEnd = dateKey(addDays(now, TODO_WEEK_DAYS))

  const overdue: TaskRef[] = []
  const todayOpen: TaskRef[] = []
  const week: TaskRef[] = []
  const later: TaskRef[] = []
  const none: TaskRef[] = []
  const done: TaskRef[] = []
  let openCount = 0
  let overdueCount = 0
  for (const task of tasks) {
    if (task.done) {
      if (showDone && matches(task, needle)) done.push(task)
      continue
    }
    openCount++
    if (task.due && task.due < today) overdueCount++
    if (!matches(task, needle)) continue
    if (!task.due) none.push(task)
    else if (task.due < today) overdue.push(task)
    else if (task.due === today) todayOpen.push(task)
    else if (task.due <= weekEnd) week.push(task)
    else later.push(task)
  }
  for (const list of [overdue, todayOpen, week, later, none]) list.sort(byDueTimePriority)
  done.sort(byDoneDesc)

  const toRow = (task: TaskRef): TodoRow => {
    if (task.done) return row(task, task.due ? { kind: 'date', date: task.due, time: task.time } : { kind: 'none' })
    if (!task.due) return row(task, { kind: 'none' })
    if (task.due < today) return row(task, { kind: 'overdue', days: daysBetween(task.due, today) })
    if (task.due === today) return row(task, task.time ? { kind: 'time', time: task.time } : { kind: 'none' })
    return row(task, { kind: 'date', date: task.due, time: task.time })
  }
  const group = (id: TodoGroupId, list: TaskRef[], limit = Infinity): TodoGroup => ({
    id,
    items: list.slice(0, limit).map(toRow),
    hidden: Math.max(0, list.length - limit),
  })
  const groups = [
    group('overdue', overdue),
    group('today', todayOpen),
    group('week', week),
    group('later', later),
    group('none', none),
    group('done', done, TODO_DONE_LIMIT),
  ].filter(entry => entry.items.length > 0)
  return {
    groups,
    openCount,
    overdueCount,
    shown: groups.reduce((sum, entry) => sum + entry.items.length, 0),
  }
}
