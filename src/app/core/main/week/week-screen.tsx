'use client'

// ALMNC-119.2：行事曆頁。月／週／日／事件四種視圖共用一個「目前日期」與一套篩選、搜尋；點卡片開右側詳情面板。
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { Search } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Count } from '@/components/v3/count'
import { DateNavArrow, DateNavReset } from '@/components/v3/date-navigation'
import { EmptyState } from '@/components/v3/empty-state'
import { Segmented } from '@/components/v3/segmented'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useDateFormats } from '@/lib/date-format'
import { dailyNotePath, toDateKey } from '@/lib/daily/format'
import { refreshJournal } from '@/lib/decide/actions'
import { useUiV3 } from '@/lib/fork-ui'
import { usePendingSlots } from '@/lib/timeslots/use-pending-slots'
import { CALENDAR_VIEWS, localDay, shiftAnchor, viewDays, weekStartsOf, type CalendarView } from '@/lib/week/dates'
import { buildPlan, countEntries, ENTRY_FILTERS, filterPlan, findEntry, type EntryFilter } from '@/lib/week/model'
import { useWeekOverlay } from '@/lib/week/overlay'
import { useCalendarRange } from '@/lib/week/use-calendar-range'
import { useCalendarViewStore } from '@/lib/week/view'
import useDailySettingsStore from '@/stores/daily-settings'
import useVaultIndexStore, { selectAllTasks } from '@/stores/vault-index'
import { PageHeader, PageSurface } from '../page-ui'
import { EventList } from './event-list'
import { EventPanel } from './event-panel'
import { MonthGrid } from './month-grid'
import { WeekGrid } from './week-grid'

const NO_EVENTS = [] as const

function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), intervalMs)
    return () => window.clearInterval(timer)
  }, [intervalMs])
  return now
}

function WeekPage() {
  const t = useTranslations('week')
  const dates = useDateFormats()
  const hide = useWeekOverlay(state => state.hide)
  const view = useCalendarViewStore(state => state.view)
  const initView = useCalendarViewStore(state => state.init)
  const setView = useCalendarViewStore(state => state.setView)
  const now = useNow()
  const today = toDateKey(now)
  const [anchor, setAnchor] = useState(() => localDay(new Date()))
  const [filter, setFilter] = useState<EntryFilter>('all')
  const [query, setQuery] = useState('')
  const [selectedKey, setSelectedKey] = useState<string | null>(null)

  const rangeDays = useMemo(() => viewDays(view, anchor), [view, anchor])
  const calendar = useCalendarRange(useMemo(() => weekStartsOf(rangeDays), [rangeDays]))
  const access = calendar.response?.access ?? 'loading'
  const events = calendar.response?.events ?? NO_EVENTS
  const tasks = useVaultIndexStore(selectAllTasks)
  const indexStatus = useVaultIndexStore(state => state.status)
  const { dailyFolder, dailyPattern, initSettings } = useDailySettingsStore()
  const proposals = usePendingSlots(today)

  useEffect(() => {
    void initSettings().catch(() => undefined)
    void refreshJournal()
    void initView()
  }, [initSettings, initView])

  const plan = useMemo(() => buildPlan({
    days: rangeDays, events, tasks, proposals,
    pathFor: date => dailyNotePath(date, dailyFolder, dailyPattern),
  }), [rangeDays, events, tasks, proposals, dailyFolder, dailyPattern])
  const counts = useMemo(() => countEntries(plan, query), [plan, query])
  const visible = useMemo(() => filterPlan(plan, filter, query), [plan, filter, query])
  const selected = findEntry(plan, selectedKey)

  const range = view === 'day' ? dates.full(anchor)
    : view === 'month' ? dates.month(anchor)
      : dates.range(rangeDays[0], rangeDays[6])
  const step = view === 'day' ? 'Day' : view === 'month' ? 'Month' : ''
  const previousLabel = t(`previous${step}` as 'previous')
  const nextLabel = t(`next${step}` as 'next')
  const noEntries = counts.all === 0

  function onKeyDown(event: KeyboardEvent) {
    // Esc 先收起詳情面板；沒有面板時才交給頁面（PageSurface）關頁。
    if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing || !selected) return
    event.preventDefault()
    setSelectedKey(null)
  }

  return (
    <PageSurface label={t('title')} onDismiss={hide} className="bg-bg text-ink">
      <PageHeader
        title={t('title')}
        subtitle={t('description')}
        onBack={hide}
        tabs={(
          <Segmented
            kind="tabs"
            label={t('tabs.label')}
            value={filter}
            onChange={setFilter}
            className="[&>button]:text-ui-compact"
            items={ENTRY_FILTERS.map(value => ({ value, label: <>{t(`tabs.${value}`)}<Count value={counts[value]} showZero /></> }))}
          />
        )}
      />
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-5 py-2">
        <div className="relative w-full max-w-64 min-w-40 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
          <Input
            type="search"
            aria-label={t('search.label')}
            placeholder={t('search.placeholder')}
            value={query}
            onChange={event => setQuery(event.target.value)}
            className="h-7 rounded-(--r) pl-8 text-ui-compact"
          />
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          <DateNavReset disabled={calendar.requesting} onClick={() => setAnchor(localDay(new Date()))}>{t('today')}</DateNavReset>
          <DateNavArrow direction="previous" disabled={calendar.requesting} aria-label={previousLabel} onClick={() => setAnchor(day => shiftAnchor(view, day, -1))} />
          <span aria-label={t('range', { range })} className="inline-flex h-7 min-w-36 items-center justify-center rounded-(--r) border border-line px-2.5 text-ui-compact font-medium tabular-nums">{range}</span>
          <DateNavArrow direction="next" disabled={calendar.requesting} aria-label={nextLabel} onClick={() => setAnchor(day => shiftAnchor(view, day, 1))} />
          <Segmented
            label={t('views.label')}
            value={view}
            onChange={(next: CalendarView) => void setView(next)}
            className="ml-2 [&>button]:text-ui-compact"
            items={CALENDAR_VIEWS.map(value => ({ value, label: t(`views.${value}`) }))}
          />
        </div>
      </div>
      {(access !== 'granted' || indexStatus !== 'ready') && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 border-b border-line px-5 py-2 text-ui-compact text-muted-ink" role="status">
          {access !== 'granted' && <span>{t(`access.${access}`)}</span>}
          {access === 'notDetermined' && <Button type="button" size="sm" className="rounded-(--r)" disabled={calendar.requesting} onClick={calendar.request}>{t('grantAccess')}</Button>}
          {indexStatus !== 'ready' && <span>{t(indexStatus === 'error' ? 'tasksUnavailable' : 'loadingTasks')}</span>}
        </div>
      )}
      <div className="flex min-h-0 flex-1" onKeyDown={onKeyDown}>
        <div className="min-h-0 min-w-0 flex-1 overflow-auto" tabIndex={0} role="region" aria-label={t('gridLabel')}>
          {indexStatus === 'ready' && access === 'granted' && noEntries && !query && (view === 'week' || view === 'day') && (
            <EmptyState className="border-b border-line px-4 py-3" text={t('empty')} />
          )}
          {view === 'month' && (
            <MonthGrid
              days={visible}
              month={anchor.getMonth()}
              today={today}
              selectedKey={selected?.key ?? null}
              onSelect={setSelectedKey}
              onOpenDay={date => { setAnchor(localDay(date)); void setView('day') }}
            />
          )}
          {(view === 'week' || view === 'day') && (
            <WeekGrid days={visible} today={today} now={now} selectedKey={selected?.key ?? null} onSelect={setSelectedKey} />
          )}
          {view === 'event' && <EventList days={visible} today={today} selectedKey={selected?.key ?? null} onSelect={setSelectedKey} />}
        </div>
        {selected && <EventPanel entry={selected} onClose={() => setSelectedKey(null)} onSelect={setSelectedKey} />}
      </div>
    </PageSurface>
  )
}

export function WeekScreen() {
  const isV3 = useUiV3()
  const visible = useWeekOverlay(state => state.visible)
  return isV3 && visible ? <WeekPage /> : null
}
