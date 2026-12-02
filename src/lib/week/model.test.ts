import { describe, expect, it } from 'vitest'
import { buildPlan, buildWeekPlan, countEntries, filterPlan, findEntry, packWeekEntries, uniqueEntries } from './model'
import { viewDays } from './dates'
import { dailyNotePath } from '@/lib/daily/format'
import type { TaskRef } from '@/lib/vault-index/index-core'

const first = new Date(2026, 10, 16)
const at = (day: number, hour = 0) => new Date(2026, 10, day, hour).getTime()
const event = { title: 'Overnight', id: 'id', calendar: 'Personal', allDay: false, start: at(16, 23), end: at(17, 1) }
const task: TaskRef = { title: 'Budget', done: false, due: '', time: '14:00', priority: 'mid', raw: '', recurrence: '', path: dailyNotePath(first), line: 5 }

describe('week plan', () => {
  it('uses the date of undated journal tasks and splits events that span midnight', () => {
    const days = buildWeekPlan({
      start: first, events: [event], tasks: [task, { ...task, line: 6, time: '', due: '2026-11-18' }],
      pathFor: dailyNotePath,
    })
    expect(days).toHaveLength(7)
    expect(days[0].timed.map(({ title, start, end }) => [title, start, end])).toEqual([
      ['Budget', 840, 870], ['Overnight', 1380, 1440],
    ])
    expect(days[1].timed).toMatchObject([{ start: 0, end: 60 }])
    expect(days[2].untimed).toMatchObject([{ title: 'Budget' }])
  })

  it('keeps all-day events in the date band with an exclusive end', () => {
    const days = buildWeekPlan({
      start: first, tasks: [], pathFor: dailyNotePath,
      events: [{ ...event, allDay: true, start: at(15), end: at(18) }],
    })
    expect(days.map(day => day.untimed.length)).toEqual([1, 1, 0, 0, 0, 0, 0])
    expect(days.every(day => !day.timed.length)).toBe(true)
  })

  it('places visually overlapping cards in separate lanes and expands isolated cards', () => {
    const entries = [0, 10, 90].map(start => ({
      key: String(start), title: 'Entry', kind: 'calendar' as const, date: '2026-11-16', start, end: start + 5,
    }))
    expect(packWeekEntries(entries).map(({ lane, lanes }) => [lane, lanes])).toEqual([[0, 2], [1, 2], [0, 1]])
  })

  it('folds a crowded time span into one "+N" slot instead of covering cards', () => {
    const entry = (key: string, start: number, end: number) => ({ key, title: key, kind: 'task' as const, date: '2026-11-16', start, end })
    const packed = packWeekEntries([entry('a', 600, 660), entry('b', 600, 660), entry('c', 610, 660), entry('d', 620, 660), entry('e', 900, 930)], 2)
    expect(packed.map(({ key, lane, lanes }) => [key, lane, lanes])).toEqual([
      ['a', 0, 2], ['overflow:b', 1, 2], ['e', 0, 1],
    ])
    expect(packed[1].overflow?.map(item => item.key)).toEqual(['b', 'c', 'd'])
    expect(packWeekEntries([entry('a', 600, 660), entry('b', 600, 660), entry('c', 600, 660)]).map(item => item.lanes)).toEqual([3, 3, 3])
  })
})

describe('calendar plan ranges and filters', () => {
  const proposal = { key: 'collect:1:1', title: 'Write report', due: '2026-11-18', time: '14:00' }
  const overnight = { ...event, start: at(18, 23), end: at(19, 1) }
  const plan = (days: Date[]) => buildPlan({
    days, events: [overnight, { ...event, id: 'standup', title: 'Standup', calendar: 'Work', start: at(18, 9), end: at(18, 10) }],
    tasks: [task, { ...task, line: 6, time: '', due: '2026-11-18', title: 'Inbox zero', done: true }],
    proposals: [proposal], pathFor: dailyNotePath,
  })

  it('lays the same entries onto a six-week month grid and a single day', () => {
    const month = plan(viewDays('month', new Date(2026, 10, 18)))
    expect(month).toHaveLength(42)
    expect(month[0].key).toBe('2026-10-26')
    expect(month.find(day => day.key === '2026-11-18')?.timed.map(item => item.title)).toEqual(['Standup', 'Write report', 'Overnight'])
    expect(plan(viewDays('day', new Date(2026, 10, 18)))).toHaveLength(1)
  })

  it('counts an event that crosses midnight once and applies the search to every count', () => {
    const days = plan(viewDays('week', new Date(2026, 10, 18)))
    expect(uniqueEntries(days).filter(item => item.title === 'Overnight')).toHaveLength(1)
    expect(countEntries(days, '')).toEqual({ all: 5, event: 2, task: 2, proposal: 1 })
    expect(countEntries(days, 'work')).toEqual({ all: 1, event: 1, task: 0, proposal: 0 })
  })

  it('filters by kind and keeps a selectable entry key stable across filters', () => {
    const days = plan(viewDays('week', new Date(2026, 10, 18)))
    const only = filterPlan(days, 'proposal', '')
    expect(only.flatMap(day => [...day.untimed, ...day.timed]).map(item => item.key)).toEqual(['collect:1:1'])
    expect(findEntry(days, 'collect:1:1')).toMatchObject({ kind: 'proposal', time: '14:00' })
    expect(findEntry(days, 'missing')).toBeUndefined()
  })
})
