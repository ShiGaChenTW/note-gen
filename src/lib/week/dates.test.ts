import { describe, expect, it } from 'vitest'
import { addMonths, isCalendarView, shiftAnchor, viewDays, weekStartsOf } from './dates'

const day = (month: number, date: number) => new Date(2026, month, date)
const keys = (days: Date[]) => days.map(item => `${item.getMonth() + 1}/${item.getDate()}`)

describe('calendar view ranges', () => {
  it('shows a Monday week, one day, or a six-week month grid around the same date', () => {
    expect(keys(viewDays('week', day(10, 18)))).toEqual(['11/16', '11/17', '11/18', '11/19', '11/20', '11/21', '11/22'])
    expect(keys(viewDays('event', day(10, 22)))).toEqual(keys(viewDays('week', day(10, 18))))
    expect(keys(viewDays('day', day(10, 18)))).toEqual(['11/18'])
    const month = viewDays('month', day(10, 18))
    expect(month).toHaveLength(42)
    expect(keys(month).slice(0, 2)).toEqual(['10/26', '10/27'])
    expect(keys(month).at(-1)).toBe('12/6')
  })

  it('steps by day, week, or month and clamps the day when the next month is shorter', () => {
    expect(keys([shiftAnchor('day', day(10, 30), 1)])).toEqual(['12/1'])
    expect(keys([shiftAnchor('week', day(10, 18), -1)])).toEqual(['11/11'])
    expect(keys([shiftAnchor('event', day(10, 18), 1)])).toEqual(['11/25'])
    expect(keys([shiftAnchor('month', day(0, 31), 1)])).toEqual(['2/28'])
    expect(keys([addMonths(day(11, 31), 2)])).toEqual(['2/28'])
    expect(keys([addMonths(day(0, 15), -1)])).toEqual(['12/15'])
  })

  it('lists the week starts a month grid touches, each once', () => {
    expect(weekStartsOf(viewDays('month', day(10, 18)))).toHaveLength(6)
    expect(weekStartsOf(viewDays('week', day(10, 18)))).toHaveLength(1)
  })

  it('recognises only the four view names', () => {
    expect(['month', 'week', 'day', 'event'].every(isCalendarView)).toBe(true)
    expect(isCalendarView('agenda')).toBe(false)
    expect(isCalendarView(undefined)).toBe(false)
  })
})
