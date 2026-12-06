'use client'

// Fork (D2): everything the Today page reads — index, settings, today's note,
// calendar — shaped by the pure today-model functions.
import { useEffect, useMemo } from 'react'
import { dailyNotePath } from '@/lib/daily/format'
import { useCalendarEvents } from '@/lib/calendar/calendar'
import { buildAgenda, buildWeek, groupTasks, staleInboxNotes } from '@/lib/today/today-model'
// Fork（almanac ALMNC-111.4）：useNow／useDailyNote／useCarryable 搬到 lib/today，日誌頁焦點面板共用
import { useCarryable, useDailyNote, useNow } from '@/lib/today/use-today-note'
import useDailySettingsStore from '@/stores/daily-settings'
import useVaultIndexStore, { selectAllTasks } from '@/stores/vault-index'

export function useTodayData() {
  const now = useNow()

  const notes = useVaultIndexStore(state => state.notes)
  const revision = useVaultIndexStore(state => state.revision)
  const indexStatus = useVaultIndexStore(state => state.status)
  const tasks = useMemo(() => selectAllTasks({ notes, revision }), [notes, revision])

  const settings = useDailySettingsStore()
  const initDailySettings = useDailySettingsStore(state => state.initSettings)
  useEffect(() => { void initDailySettings() }, [initDailySettings])
  const todayPath = dailyNotePath(now, settings.dailyFolder, settings.dailyPattern)

  const dailyNote = useDailyNote(todayPath, notes.get(todayPath)?.mtime ?? 0)
  const carryable = useCarryable(now, revision)
  const calendar = useCalendarEvents(now)

  const groups = useMemo(() => groupTasks(tasks, now), [tasks, now])
  const agenda = useMemo(
    () => buildAgenda({ now, dailyNote, tasks, events: calendar.events }),
    [now, dailyNote, tasks, calendar.events],
  )
  const week = useMemo(() => buildWeek({
    now,
    tasks,
    dailyNotePathFor: day => dailyNotePath(day, settings.dailyFolder, settings.dailyPattern),
    hasNote: path => notes.has(path),
  }), [now, tasks, notes, settings.dailyFolder, settings.dailyPattern])
  const staleInbox = useMemo(
    () => staleInboxNotes(notes.values(), settings.inboxFolder, settings.staleDays, now),
    [notes, settings.inboxFolder, settings.staleDays, now],
  )

  return {
    now,
    tasks,
    indexStatus,
    staleDays: settings.staleDays,
    dailyNote,
    carryable,
    calendar,
    groups,
    agenda,
    week,
    staleInbox,
  }
}
