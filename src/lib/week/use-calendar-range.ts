'use client'

import { useEffect, useState } from 'react'
import type { CalendarAccess, CalendarResponse } from '@/lib/calendar/calendar'
import { loadCalendarWeek, requestCalendarWeekAccess } from './calendar'

/** Merge week reads into one answer: any week that is not readable decides the access, and an event is kept once. */
export function mergeWeekResponses(responses: readonly CalendarResponse[]): CalendarResponse {
  const blocked = responses.find(response => response.access !== 'granted')
  const access: CalendarAccess = blocked?.access ?? 'granted'
  const events = new Map<string, CalendarResponse['events'][number]>()
  for (const response of responses) for (const event of response.events) events.set(`${event.id}:${event.start}`, event)
  return { access, events: [...events.values()] }
}

/**
 * Calendar events for the weeks a view touches (one for week, day and event; up to six for month).
 * The native read only accepts a seven-day range, so a month is read week by week.
 */
export function useCalendarRange(starts: readonly Date[]) {
  const key = starts.map(start => start.getTime()).join(',')
  const [result, setResult] = useState<{ key: string, response: CalendarResponse }>()
  const [requesting, setRequesting] = useState(false)

  useEffect(() => {
    const weeks = key ? key.split(',').map(ms => new Date(Number(ms))) : []
    let sequence = 0
    let cancelled = false
    async function load() {
      const ticket = ++sequence
      const [first, ...rest] = weeks
      if (!first) return
      // Ask the system once, on the first week; the others then read with whatever was decided.
      const head = await (requesting ? requestCalendarWeekAccess(first) : loadCalendarWeek(first))
      const others = await Promise.all(rest.map(start => loadCalendarWeek(start)))
      if (cancelled || ticket !== sequence) return
      setResult({ key, response: mergeWeekResponses([head, ...others]) })
      if (requesting) setRequesting(false)
    }
    void load()
    if (requesting) return () => { cancelled = true }
    const timer = window.setInterval(load, 5 * 60_000)
    window.addEventListener('focus', load)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener('focus', load)
    }
  }, [key, requesting])

  return { response: result?.key === key ? result.response : undefined, requesting, request: () => setRequesting(true) }
}
