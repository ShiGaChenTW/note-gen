import { toDateKey } from '@/lib/daily/format'
import { slotToMinutes } from '@/lib/today/schedule'
import type { CalendarEvent } from '@/lib/today/today-model'
import type { TaskRef } from '@/lib/vault-index/index-core'
import { localDay, weekDays } from './dates'

export type EntryKind = 'calendar' | 'task' | 'proposal'

export interface WeekEntry {
  key: string
  kind: EntryKind
  title: string
  /** YYYY-MM-DD of the day this segment sits on. */
  date: string
  done?: boolean
  decisionKey?: string
  /** Start time label of a scheduled task or a proposed slot; empty for an unscheduled task. */
  time?: string
  task?: TaskRef
  event?: CalendarEvent
}

export interface TimedWeekEntry extends WeekEntry {
  start: number
  end: number
}

export interface WeekPlanDay {
  date: Date
  key: string
  untimed: WeekEntry[]
  timed: TimedWeekEntry[]
}

export interface WeekSlot {
  key: string
  title: string
  due: string
  time: string
}

const DAY_MINUTES = 24 * 60
export const TASK_MINUTES = 30
const MIN_CARD_MINUTES = 25

function minuteOfDay(time: number): number {
  const date = new Date(time)
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}

export function weekTime(minutes: number): string {
  const whole = Math.floor(minutes)
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`
}

/** Lay entries onto any list of local days: a week, one day, or a six-week month grid. */
export function buildPlan(input: {
  days: readonly Date[]
  events: readonly CalendarEvent[]
  tasks: readonly TaskRef[]
  pathFor: (date: Date) => string
  proposals?: readonly WeekSlot[]
}): WeekPlanDay[] {
  const { events, tasks, pathFor, proposals = [] } = input
  const days = input.days.map((date): WeekPlanDay => ({ date, key: toDateKey(date), timed: [], untimed: [] }))
  const byDate = new Map(days.map(day => [day.key, day]))
  const byPath = new Map(days.map(day => [pathFor(day.date), day]))

  for (const day of days) {
    const start = day.date.getTime()
    const end = localDay(day.date, 1).getTime()
    for (const event of events) {
      if (!(event.start < end && event.end > start && event.end > event.start)) continue
      const entry = { key: `calendar:${event.id}:${event.start}`, kind: 'calendar' as const, title: event.title, date: day.key, event }
      if (event.allDay) {
        day.untimed.push(entry)
      } else {
        const from = event.start <= start ? 0 : minuteOfDay(event.start)
        const to = event.end >= end ? DAY_MINUTES : minuteOfDay(event.end)
        // A clock change may fold the wall-clock end before its start.
        const fallbackEnd = from + (event.end - event.start) / 60_000
        day.timed.push({ ...entry, start: from, end: Math.min(DAY_MINUTES, to > from ? to : fallbackEnd) })
      }
    }
  }

  for (const task of tasks) {
    const day = task.due ? byDate.get(task.due) : byPath.get(task.path)
    if (!day || !task.title) continue
    const entry = { key: `task:${task.path}:${task.line}`, kind: 'task' as const, title: task.title, done: task.done, date: day.key, time: task.time, task }
    addTaskEntry(day, entry, task.time)
  }
  for (const slot of proposals) {
    const day = byDate.get(slot.due)
    if (day) addTaskEntry(day, { key: slot.key, kind: 'proposal', title: slot.title, date: day.key, decisionKey: slot.key, time: slot.time }, slot.time)
  }
  for (const day of days) day.timed.sort((a, b) => a.start - b.start)
  return days
}

export function buildWeekPlan(input: {
  start: Date
  events: readonly CalendarEvent[]
  tasks: readonly TaskRef[]
  pathFor: (date: Date) => string
  proposals?: readonly WeekSlot[]
}): WeekPlanDay[] {
  const { start, ...rest } = input
  return buildPlan({ days: weekDays(start), ...rest })
}

function addTaskEntry(day: WeekPlanDay, entry: WeekEntry, time: string) {
  const start = slotToMinutes(time)
  if (start >= 0 && start < DAY_MINUTES) day.timed.push({ ...entry, start, end: Math.min(DAY_MINUTES, start + TASK_MINUTES) })
  else day.untimed.push(entry)
}

// ---------- 篩選與計數（頁首的全部／事件／待辦事項／提案） ----------

export type EntryFilter = 'all' | 'event' | 'task' | 'proposal'
export const ENTRY_FILTERS: readonly EntryFilter[] = ['all', 'event', 'task', 'proposal']

const FILTER_KIND: Record<Exclude<EntryFilter, 'all'>, EntryKind> = { event: 'calendar', task: 'task', proposal: 'proposal' }

export function entryMatches(entry: WeekEntry, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase()
  if (!needle) return true
  return [entry.title, entry.event?.calendar ?? ''].some(text => text.toLocaleLowerCase().includes(needle))
}

function dayEntries(day: WeekPlanDay): WeekEntry[] {
  return [...day.untimed, ...day.timed]
}

/** Entries of a plan once per key: an event that crosses midnight sits on two days but is one event. */
export function uniqueEntries(days: readonly WeekPlanDay[]): WeekEntry[] {
  const seen = new Map<string, WeekEntry>()
  for (const day of days) for (const entry of dayEntries(day)) if (!seen.has(entry.key)) seen.set(entry.key, entry)
  return [...seen.values()]
}

export function filterPlan(days: readonly WeekPlanDay[], filter: EntryFilter, query: string): WeekPlanDay[] {
  const keep = (entry: WeekEntry) => (filter === 'all' || entry.kind === FILTER_KIND[filter]) && entryMatches(entry, query)
  return days.map(day => ({ ...day, untimed: day.untimed.filter(keep), timed: day.timed.filter(keep) }))
}

export function countEntries(days: readonly WeekPlanDay[], query: string): Record<EntryFilter, number> {
  const counts: Record<EntryFilter, number> = { all: 0, event: 0, task: 0, proposal: 0 }
  for (const entry of uniqueEntries(days)) {
    if (!entryMatches(entry, query)) continue
    counts.all += 1
    counts[entry.kind === 'calendar' ? 'event' : entry.kind] += 1
  }
  return counts
}

export function findEntry(days: readonly WeekPlanDay[], key: string | null): WeekEntry | undefined {
  return key ? uniqueEntries(days).find(entry => entry.key === key) : undefined
}

/** One day's cards in reading order: all-day and unscheduled first, then by start time. */
export function orderedDayEntries(day: WeekPlanDay): WeekEntry[] {
  return dayEntries(day)
}

// ---------- 同時段重疊 ----------

export interface PackedEntry extends TimedWeekEntry {
  visualEnd: number
  lane: number
  lanes: number
  /** A "+N" slot: the entries that did not fit beside each other in this time span. */
  overflow?: TimedWeekEntry[]
}

/**
 * Assign lane widths per contiguous overlap group, including the minimum card height.
 * With maxLanes, a group needing more lanes keeps maxLanes - 1 cards side by side and folds the rest into one "+N" slot,
 * so a narrow column never shrinks cards below a readable width and nothing is covered.
 */
export function packWeekEntries(entries: readonly TimedWeekEntry[], maxLanes = Number.POSITIVE_INFINITY): PackedEntry[] {
  const groups: PackedEntry[][] = []
  let ends: number[] = []
  let group: PackedEntry[] = []
  const cap = Math.max(2, maxLanes)

  function finishGroup() {
    if (!group.length) return
    const lanes = ends.length
    if (lanes <= cap) {
      for (const item of group) item.lanes = lanes
      groups.push(group)
      return
    }
    const shown = group.filter(item => item.lane < cap - 1)
    const hidden = group.filter(item => item.lane >= cap - 1)
    for (const item of shown) item.lanes = cap
    groups.push([...shown, {
      ...hidden[0],
      key: `overflow:${hidden[0].key}`,
      start: Math.min(...hidden.map(item => item.start)),
      end: Math.max(...hidden.map(item => item.end)),
      visualEnd: Math.max(...hidden.map(item => item.visualEnd)),
      lane: cap - 1,
      lanes: cap,
      overflow: hidden,
    }])
  }

  for (const entry of entries) {
    if (ends.every(end => end <= entry.start)) {
      finishGroup()
      group = []
      ends = []
    }
    const free = ends.findIndex(end => end <= entry.start)
    const lane = free === -1 ? ends.length : free
    const visualEnd = Math.min(DAY_MINUTES, Math.max(entry.end, entry.start + MIN_CARD_MINUTES))
    ends[lane] = visualEnd
    const item: PackedEntry = { ...entry, visualEnd, lane, lanes: 0 }
    group.push(item)
  }
  finishGroup()
  return groups.flat()
}
