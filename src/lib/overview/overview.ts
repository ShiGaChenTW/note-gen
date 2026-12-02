// Fork（almanac ALMNC-113.1）：總覽（取代原本的「今天」頁）的資料組裝。純函式、無 I/O；now 由參數注入。
// 一欄由上到下：招呼語＋一句說明 → 行程 → 今日誌整理（ALMNC-113.2）→ 任務 → 狀態。
// 說明句與各區數字都由本地事實組成，不呼叫模型。
import type { DailyNote } from '@/lib/daily/daily-note'
import { projectTag } from '@/lib/commander/consolidate'
import { buildAgenda, dateKey, daysBetween, type AgendaKind, type CalendarEvent } from '@/lib/today/today-model'
import type { TaskRef } from '@/lib/vault-index/index-core'

const DAY_MS = 86_400_000

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  next.setDate(next.getDate() + days)
  return next
}

function clock(ms: number): string {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** next-intl 的 t（或 createTranslator 的結果），只用到「鍵＋值」這個形狀。 */
export type Translate = (key: string, values?: Record<string, string | number>) => string

// ---------- 招呼語 ----------

export type GreetingPeriod = 'morning' | 'afternoon' | 'evening'

/** 5–11 早安、11–18 午安、18 之後（含凌晨 5 點前）晚安。 */
export function greetingPeriod(now: Date): GreetingPeriod {
  const hour = now.getHours()
  if (hour >= 5 && hour < 11) return 'morning'
  if (hour >= 11 && hour < 18) return 'afternoon'
  return 'evening'
}

/** 招呼語接設定裡的使用者名稱；沒設定（空白）只寫招呼語。t 的命名空間是 todayV3。 */
export function formatGreeting(t: Translate, now: Date, name?: string | null): string {
  const greeting = t(`greeting.${greetingPeriod(now)}`)
  const trimmed = name?.trim()
  return trimmed ? t('greeting.named', { greeting, name: trimmed }) : greeting
}

// ---------- 行程 ----------

export type ScheduleKind = AgendaKind | 'proposal' | 'allDay'

export interface ScheduleRow {
  key: string
  kind: ScheduleKind
  title: string
  start: number
  /** 有結束時間的才有（行事曆事件、提案時段）。 */
  end: number | null
  /** 0 = 今天、1 = 明天…… */
  dayOffset: number
  task?: TaskRef
}

export interface ScheduleView {
  rows: ScheduleRow[]
  /** 現在線畫在 rows 的第幾列之前（等於 rows.length 時畫在最後）。 */
  nowIndex: number
  /** 今天還沒結束的行程數（不含全天事件、秘書的提案）。 */
  remainingToday: number
  /** 今天下一個還沒開始的行程；沒有為 null。 */
  next: ScheduleRow | null
}

export const SCHEDULE_UPCOMING_LIMIT = 2
/** 「接下來最近 2 個」往後看幾天。 */
export const SCHEDULE_LOOKAHEAD_DAYS = 7
export const PROPOSAL_MINUTES = 30

export interface PendingSlot {
  key: string
  title: string
  /** HH:mm */
  time: string
}

function slotStart(now: Date, time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time)
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return null
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(match[1]), Number(match[2])).getTime()
}

/**
 * 總覽的行程區：今天剩下的行程（有時間的任務、行事曆事件、每日筆記時段），加上接下來最近 2 個（可在明天以後），
 * 秘書提的時段（今天、還沒結束的）照時間穿插；現在線放在第一個還沒開始的項目前面。
 * events 可以包含今天以後的事件（總覽一次讀 7 天）。
 */
export function buildOverviewSchedule(input: {
  now: Date
  dailyNote: DailyNote | null
  tasks: readonly TaskRef[]
  events: readonly CalendarEvent[]
  proposals?: readonly PendingSlot[]
  upcomingLimit?: number
}): ScheduleView {
  const { now, dailyNote, tasks, events, proposals = [], upcomingLimit = SCHEDULE_UPCOMING_LIMIT } = input
  const t = now.getTime()
  const todayStart = startOfDay(now)
  const tomorrowStart = addDays(now, 1).getTime()
  const horizon = addDays(now, SCHEDULE_LOOKAHEAD_DAYS + 1).getTime()
  const today = dateKey(now)

  const todayEvents = events.filter(event => event.start < tomorrowStart && event.end > todayStart)
  const allDay: ScheduleRow[] = todayEvents.filter(event => event.allDay)
    .map(event => ({ key: `allday:${event.id}`, kind: 'allDay', title: event.title, start: todayStart, end: null, dayOffset: 0 }))
  const remaining: ScheduleRow[] = buildAgenda({ now, dailyNote, tasks, events: todayEvents })
    .filter(item => item.state !== 'past')
    .map(item => ({
      key: item.key,
      kind: item.kind,
      title: item.title,
      start: item.start,
      end: item.kind === 'calendar' ? item.end : null,
      dayOffset: 0,
      task: item.task,
    }))
  const slots: ScheduleRow[] = proposals.flatMap(slot => {
    const start = slotStart(now, slot.time)
    if (start === null || start + PROPOSAL_MINUTES * 60_000 <= t) return []
    return [{ key: slot.key, kind: 'proposal' as const, title: slot.title, start, end: start + PROPOSAL_MINUTES * 60_000, dayOffset: 0 }]
  })

  // 明天以後：有時間的任務與行事曆事件，取最近的幾個
  const later: ScheduleRow[] = []
  for (const event of events) {
    if (event.allDay || event.start < tomorrowStart || event.start >= horizon) continue
    later.push({ key: `cal:${event.id}`, kind: 'calendar', title: event.title, start: event.start, end: event.end, dayOffset: Math.round((startOfDay(new Date(event.start)) - todayStart) / DAY_MS) })
  }
  for (const task of tasks) {
    if (task.done || !task.time || !task.due || task.due <= today) continue
    const offset = daysBetween(today, task.due)
    if (offset > SCHEDULE_LOOKAHEAD_DAYS) continue
    const [h, m] = task.time.split(':').map(Number)
    const day = addDays(now, offset)
    later.push({ key: `task:${task.path}:${task.line}`, kind: 'task', title: task.title, start: new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime(), end: null, dayOffset: offset, task })
  }
  later.sort((a, b) => a.start - b.start || a.key.localeCompare(b.key))

  const todayRows = [...remaining, ...slots].sort((a, b) => a.start - b.start || a.key.localeCompare(b.key))
  const rows = [...allDay, ...todayRows, ...later.slice(0, upcomingLimit)]
  const firstFuture = rows.findIndex(row => row.kind !== 'allDay' && row.start > t)
  return {
    rows,
    nowIndex: firstFuture < 0 ? allDay.length + todayRows.length : firstFuture,
    remainingToday: remaining.length,
    next: remaining.find(row => row.start > t) ?? null,
  }
}

// ---------- 任務 ----------

export const TASK_GROUP_LIMIT = 5
/** 「7 天內」：明天起算 7 天。 */
export const TASK_WEEK_DAYS = 7

export type OverviewTaskMeta =
  | { kind: 'overdue', days: number }
  | { kind: 'time', time: string }
  | { kind: 'date', date: string }
  | { kind: 'none' }

export interface OverviewTaskRow {
  key: string
  title: string
  done: boolean
  meta: OverviewTaskMeta
  task: TaskRef
}

export type OverviewTaskGroupId = 'overdue' | 'today' | 'week'

export interface OverviewTaskGroup {
  id: OverviewTaskGroupId
  /** 最多 TASK_GROUP_LIMIT 筆。 */
  items: OverviewTaskRow[]
  /** 超過上限沒列出的筆數。 */
  hidden: number
}

export interface OverviewTasks {
  /** 只放有內容的組，順序固定：逾期、今天、7 天內。 */
  groups: OverviewTaskGroup[]
  /** 各組沒列出的總數（「還有 N 件 ›」）。 */
  hidden: number
  /** 任務標題右側「今天 已完成 / 總數」：總數＝逾期＋今天到期未完成＋今天完成。 */
  doneToday: number
  todayTotal: number
  /** 待辦件數（逾期＋今天＋7 天內，未完成）。 */
  openCount: number
  overdueCount: number
}

const DONE_DATE_RE = /✅️?\s*(\d{4}-\d{2}-\d{2})/u
const PRIORITY_RANK = { high: 0, mid: 1, low: 2 } as const

export function byDueTimePriority(a: TaskRef, b: TaskRef): number {
  if (a.due !== b.due) return a.due < b.due ? -1 : 1
  if (a.time !== b.time) return (a.time || '99') < (b.time || '99') ? -1 : 1
  if (a.priority !== b.priority) return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
  return a.path === b.path ? a.line - b.line : a.path < b.path ? -1 : 1
}

function row(task: TaskRef, meta: OverviewTaskMeta): OverviewTaskRow {
  return { key: `${task.path}:${task.line}`, title: task.title, done: task.done, meta, task }
}

function cap(id: OverviewTaskGroupId, rows: OverviewTaskRow[], limit: number): OverviewTaskGroup {
  return { id, items: rows.slice(0, limit), hidden: Math.max(0, rows.length - limit) }
}

/** 任務分逾期、今天、7 天內三組，每組最多 limit 筆；今天完成的接在今天那組未完成的後面，方便取消勾選。 */
export function buildOverviewTasks(tasks: readonly TaskRef[], now: Date, limit = TASK_GROUP_LIMIT): OverviewTasks {
  const today = dateKey(now)
  const weekEnd = dateKey(addDays(now, TASK_WEEK_DAYS))
  const overdue: TaskRef[] = []
  const todayOpen: TaskRef[] = []
  const week: TaskRef[] = []
  const doneToday: TaskRef[] = []
  for (const task of tasks) {
    if (task.done) {
      if (task.raw.match(DONE_DATE_RE)?.[1] === today) doneToday.push(task)
      continue
    }
    if (!task.due) continue
    if (task.due < today) overdue.push(task)
    else if (task.due === today) todayOpen.push(task)
    else if (task.due <= weekEnd) week.push(task)
  }
  for (const list of [overdue, todayOpen, week, doneToday]) list.sort(byDueTimePriority)

  const groups = [
    cap('overdue', overdue.map(task => row(task, { kind: 'overdue', days: daysBetween(task.due, today) })), limit),
    cap('today', [...todayOpen, ...doneToday].map(task => row(task, task.time ? { kind: 'time', time: task.time } : { kind: 'none' })), limit),
    cap('week', week.map(task => row(task, { kind: 'date', date: task.due })), limit),
  ].filter(group => group.items.length > 0)
  return {
    groups,
    hidden: groups.reduce((sum, group) => sum + group.hidden, 0),
    doneToday: doneToday.length,
    todayTotal: overdue.length + todayOpen.length + doneToday.length,
    openCount: overdue.length + todayOpen.length + week.length,
    overdueCount: overdue.length,
  }
}

// ---------- 說明句 ----------

export interface OverviewSummaryInput {
  remaining: number
  next: { time: string, title: string } | null
  open: number
  overdue: number
}

export function summaryInput(schedule: ScheduleView, tasks: OverviewTasks): OverviewSummaryInput {
  return {
    remaining: schedule.remainingToday,
    next: schedule.next ? { time: clock(schedule.next.start), title: schedule.next.title } : null,
    open: tasks.openCount,
    overdue: tasks.overdueCount,
  }
}

/**
 * 招呼語下一句，固定句型：剩幾個行程、下一個是什麼、待辦幾件、逾期幾件；數字為 0 的片段省略，
 * 全部為 0 時寫「今天沒有行程，也沒有待辦。」。t 的命名空間是 todayV3。
 */
export function formatOverviewSummary(t: Translate, input: OverviewSummaryInput): string {
  const clauses: string[][] = []
  if (input.remaining > 0) {
    clauses.push([
      t('summary.schedule', { count: input.remaining }),
      ...(input.next ? [t('summary.next', { time: input.next.time, title: input.next.title })] : []),
    ])
  }
  if (input.open > 0) {
    clauses.push([
      t('summary.todo', { count: input.open }),
      ...(input.overdue > 0 ? [t('summary.overdue', { count: input.overdue })] : []),
    ])
  }
  if (clauses.length === 0) return t('summary.empty')
  return clauses.map(parts => parts.join(t('summary.comma'))).join(t('summary.semicolon')) + t('summary.end')
}

// ---------- 狀態：進行中專案與停滯 ----------

export const STALE_DAYS = 7
/** 專案筆記 status 是這些值時不算進行中。 */
const INACTIVE_PROJECT_STATUSES = new Set(['archived', 'paused', 'done', 'dropped'])
const TAG_RE = /#([\p{L}\p{N}_/-]+)/gu

export interface ProjectNoteLike {
  path: string
  /** 毫秒；0＝取不到。 */
  mtime: number
  frontmatter: Record<string, unknown> | null
  tasks: ReadonlyArray<{ raw: string }>
}

export interface ProjectHealth {
  active: number
  stale: number
  /** 停滯的專案名（排序過）。 */
  staleNames: string[]
}

function projectName(note: ProjectNoteLike): string {
  const title = note.frontmatter?.title
  if (typeof title === 'string' && title.trim()) return title.trim()
  return note.path.split('/').pop()!.replace(/\.md$/i, '')
}

function isActiveProject(note: ProjectNoteLike): boolean {
  const fm = note.frontmatter
  if (!fm || typeof fm.type !== 'string' || fm.type.trim().toLowerCase() !== 'project') return false
  const status = typeof fm.status === 'string' ? fm.status.trim().toLowerCase() : ''
  return !INACTIVE_PROJECT_STATUSES.has(status)
}

/**
 * 進行中專案（frontmatter type: project、沒封存／暫停／完成／放棄）的數量與停滯數：
 * 7 天內專案筆記本身與「掛該專案標籤的任務」（任務所在筆記）都沒修改，算停滯。
 * mtime 取不到（0）視為不知道，不算停滯，避免誤報。
 */
export function projectHealth(notes: Iterable<ProjectNoteLike>, now: Date, staleDays = STALE_DAYS): ProjectHealth {
  const cutoff = now.getTime() - staleDays * DAY_MS
  const list = [...notes]
  // 每個標籤（小寫）最近一次被修改的時間：任務所在筆記的 mtime
  const tagTouched = new Map<string, number>()
  for (const note of list) {
    for (const task of note.tasks) {
      for (const match of task.raw.matchAll(TAG_RE)) {
        const tag = match[1].toLowerCase()
        tagTouched.set(tag, Math.max(tagTouched.get(tag) ?? 0, note.mtime))
      }
    }
  }
  const staleNames: string[] = []
  let active = 0
  for (const note of list) {
    if (!isActiveProject(note)) continue
    active++
    if (note.mtime === 0 || note.mtime >= cutoff) continue
    const name = projectName(note)
    const tag = projectTag(name)?.toLowerCase()
    const touched = tag ? tagTouched.get(tag) ?? -1 : -1
    if (touched === 0 || touched >= cutoff) continue
    staleNames.push(name)
  }
  return { active, stale: staleNames.length, staleNames: staleNames.sort((a, b) => a.localeCompare(b)) }
}
