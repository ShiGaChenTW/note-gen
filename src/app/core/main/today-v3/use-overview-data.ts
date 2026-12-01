'use client'

// Fork（almanac ALMNC-113.1）：總覽讀的資料。把既有來源（索引、今天的每日筆記、行事曆 7 天、秘書的時段提案、
// 工作台、資料源）讀進來，交給 lib/overview/overview.ts 的純函式組成一欄式總覽。不綁單一日期：一律以「現在」為準。
import { useCallback, useEffect, useMemo, useState } from 'react'
import { invokeCalendar, type CalendarAccess } from '@/lib/calendar/calendar'
import { parseDailyNote } from '@/lib/daily/daily-note'
import { dailyNotePath, toDateKey } from '@/lib/daily/format'
import { readNote } from '@/lib/daily/note-io'
import {
  buildOverviewSchedule, buildOverviewTasks, projectHealth, SCHEDULE_LOOKAHEAD_DAYS, summaryInput,
} from '@/lib/overview/overview'
import { loadOverviewUserName } from '@/lib/overview/user-name'
import { usePendingSlots } from '@/lib/timeslots/use-pending-slots'
import type { CalendarEvent } from '@/lib/today/today-model'
import type { TaskRef } from '@/lib/vault-index/index-core'
import { matchesStatus } from '@/lib/workbench/sources-tab'
import { useSourceRows, useWorkbenchCount } from '@/lib/workbench/use-workbench'
import useDailySettingsStore from '@/stores/daily-settings'
import useSettingStore from '@/stores/setting'
import useVaultIndexStore, { selectAllTasks } from '@/stores/vault-index'

/** 分鐘級的「現在」，讓現在線與招呼語每分鐘更新。 */
function useMinuteNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer: number | undefined
    const align = window.setTimeout(() => {
      setNow(new Date())
      timer = window.setInterval(() => setNow(new Date()), 60_000)
    }, 60_000 - (Date.now() % 60_000))
    return () => {
      window.clearTimeout(align)
      if (timer) window.clearInterval(timer)
    }
  }, [])
  return now
}

/** 今天的每日筆記全文；檔案變動（mtime）時重讀。沒有檔案或讀不到（瀏覽器預覽）為 null。 */
function useJournalContent(path: string, mtime: number): string | null {
  const [content, setContent] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    void readNote(path).then(text => { if (!cancelled) setContent(text) }).catch(() => { if (!cancelled) setContent(null) })
    return () => { cancelled = true }
  }, [path, mtime])
  return content
}

const CALENDAR_REFRESH_MS = 5 * 60_000

/** 今天起 8 天（今天＋接下來 7 天）的行事曆事件；每 5 分鐘與切回視窗時重讀。只讀不寫。 */
function useUpcomingCalendar(now: Date): { access: CalendarAccess | 'loading', events: CalendarEvent[] } {
  const dayKey = toDateKey(now)
  const [state, setState] = useState<{ access: CalendarAccess | 'loading', events: CalendarEvent[] }>({ access: 'loading', events: [] })
  const load = useCallback(async () => {
    const [y, m, d] = dayKey.split('-').map(Number)
    const start = new Date(y, m - 1, d).getTime()
    const end = new Date(y, m - 1, d + SCHEDULE_LOOKAHEAD_DAYS + 1).getTime()
    const response = await invokeCalendar('calendar_events', { start, end })
    setState({ access: response.access, events: response.events })
  }, [dayKey])
  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), CALENDAR_REFRESH_MS)
    const onFocus = () => void load()
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [load])
  return state
}

/** 設定裡的使用者名稱（store.json 的 userName）；沒設定為空字串。 */
function useUserName(): string {
  const [name, setName] = useState('')
  useEffect(() => {
    let active = true
    void loadOverviewUserName().then(value => { if (active) setName(value) })
    return () => { active = false }
  }, [])
  return name
}

/**
 * 開發預覽用（不進 production）：瀏覽器沒有 Tauri，截圖時從頁面塞示範資料。
 * window.__almanacTodayDemo = { now, journalContent, events, tasks, userName }
 */
interface OverviewDemo {
  now?: number
  journalContent?: string
  events?: CalendarEvent[]
  tasks?: TaskRef[]
  userName?: string
}
function readDemo(): OverviewDemo | undefined {
  if (process.env.NODE_ENV === 'production' || typeof window === 'undefined') return undefined
  return (window as unknown as { __almanacTodayDemo?: OverviewDemo }).__almanacTodayDemo
}

export function useOverviewData() {
  const realNow = useMinuteNow()
  const demo = readDemo()
  const now = demo?.now ? new Date(demo.now) : realNow
  const notes = useVaultIndexStore(state => state.notes)
  const revision = useVaultIndexStore(state => state.revision)
  const indexedTasks = useMemo(() => selectAllTasks({ notes, revision }), [notes, revision])
  const tasks = demo?.tasks ?? indexedTasks

  const workspace = useSettingStore(state => state.workspacePath)
  const dailyFolder = useDailySettingsStore(state => state.dailyFolder)
  const dailyPattern = useDailySettingsStore(state => state.dailyPattern)
  const initDailySettings = useDailySettingsStore(state => state.initSettings)
  useEffect(() => { void initDailySettings() }, [initDailySettings])
  const todayPath = dailyNotePath(now, dailyFolder, dailyPattern)
  const journalMtime = notes.get(todayPath)?.mtime ?? 0
  const readContent = useJournalContent(todayPath, journalMtime)
  const journalContent = demo?.journalContent !== undefined ? demo.journalContent : readContent
  const dailyNote = useMemo(() => (journalContent === null ? null : parseDailyNote(journalContent)), [journalContent])

  const calendar = useUpcomingCalendar(now)
  const events = demo?.events ?? calendar.events
  // 秘書的時段提案（工作台裡待決的），和工作台共用同一份狀態
  const pendingSlots = usePendingSlots(toDateKey(now))

  const schedule = useMemo(
    () => buildOverviewSchedule({ now, dailyNote, tasks, events, proposals: pendingSlots }),
    [now, dailyNote, tasks, events, pendingSlots],
  )
  const taskView = useMemo(() => buildOverviewTasks(tasks, now), [tasks, now])
  const summary = useMemo(() => summaryInput(schedule, taskView), [schedule, taskView])

  const workbench = useWorkbenchCount()
  const sourceRows = useSourceRows()
  const sources = useMemo(() => sourceRows.filter(row => matchesStatus(row, 'pending')).length, [sourceRows])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const projects = useMemo(() => projectHealth(notes.values(), now), [notes, revision, now])

  const storedName = useUserName()
  const userName = demo?.userName ?? storedName

  return {
    now,
    tasks,
    todayPath,
    /** 今天日誌筆記的全文（沒有為 null）與修改時間（ms；今日誌整理判斷「有新內容」與退回原文用）。 */
    journalContent,
    journalMtime,
    workspace,
    userName,
    schedule,
    taskView,
    summary,
    status: { workbench, sources, projects },
    calendarAccess: calendar.access,
  }
}

export type OverviewData = ReturnType<typeof useOverviewData>
