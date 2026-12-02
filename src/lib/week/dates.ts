/** Step by local calendar days so a DST transition cannot shift the week by an hour. */
export function localDay(day: Date, offset = 0): Date {
  const next = new Date(day)
  next.setDate(next.getDate() + offset)
  next.setHours(0, 0, 0, 0)
  return next
}

/** Monday in the week containing this date. */
export function weekStart(day: Date): Date {
  return localDay(day, -((day.getDay() + 6) % 7))
}

/** Seven local dates beginning at the supplied date. */
export function weekDays(start: Date): Date[] {
  return Array.from({ length: 7 }, (_, index) => localDay(start, index))
}

// ALMNC-119.2：行事曆頁的四種視圖共用同一個「目前日期」，換視圖只換範圍、不換日期。
export const CALENDAR_VIEWS = ['month', 'week', 'day', 'event'] as const
export type CalendarView = typeof CALENDAR_VIEWS[number]

export function isCalendarView(value: unknown): value is CalendarView {
  return typeof value === 'string' && (CALENDAR_VIEWS as readonly string[]).includes(value)
}

const MONTH_GRID_WEEKS = 6

/** First day of the month containing this date, at local midnight. */
export function monthStart(day: Date): Date {
  const first = localDay(day)
  first.setDate(1)
  return first
}

/** Move by whole months and clamp the day, so Jan 31 + 1 month is Feb 28/29 rather than Mar 3. */
export function addMonths(day: Date, offset: number): Date {
  const next = localDay(day)
  const wanted = next.getDate()
  next.setDate(1)
  next.setMonth(next.getMonth() + offset)
  const length = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()
  next.setDate(Math.min(wanted, length))
  return next
}

/** The local dates a view shows around its current date. Month is a fixed six-week grid starting on Monday. */
export function viewDays(view: CalendarView, anchor: Date): Date[] {
  if (view === 'day') return [localDay(anchor)]
  if (view === 'month') {
    const first = weekStart(monthStart(anchor))
    return Array.from({ length: MONTH_GRID_WEEKS * 7 }, (_, index) => localDay(first, index))
  }
  return weekDays(weekStart(anchor))
}

/** Previous (-1) or next (1) page of a view; day moves by one day, week and event by a week, month by a month. */
export function shiftAnchor(view: CalendarView, anchor: Date, direction: -1 | 1): Date {
  if (view === 'day') return localDay(anchor, direction)
  if (view === 'month') return addMonths(anchor, direction)
  return localDay(anchor, direction * 7)
}

/** Mondays of every week the supplied days touch, in order and without repeats. */
export function weekStartsOf(days: readonly Date[]): Date[] {
  const starts = new Map<number, Date>()
  for (const day of days) {
    const start = weekStart(day)
    starts.set(start.getTime(), start)
  }
  return [...starts.values()]
}
