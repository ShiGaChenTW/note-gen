'use client'

// Fork（almanac ALMNC-119.3）：日誌頁。和「我的筆記」中間欄一樣是編輯器左邊的一欄：上面月曆（有日誌的日子標小點）、
// 下面日誌清單（新→舊）；點日期或清單在右邊的既有編輯器打開那天的日誌筆記（openDailyNote），
// 所以存檔、和檔案樹開同一則筆記都是同一份編輯器狀態，不另寫存檔。那天還沒有日誌時顯示「新增」，照每日筆記範本建立。
// 日誌筆記的資料夾與檔名格式沿用每日筆記設定（src/lib/daily/format.ts）。
import { useEffect, useMemo, useState } from 'react'
import { NotebookPen, Plus, X } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { Calendar } from '@/components/ui/calendar'
import { DateNavArrow, DateNavReset } from '@/components/v3/date-navigation'
import { EmptyState } from '@/components/v3/empty-state'
import { dateFromKey } from '@/lib/daily/daily-nav'
import { toDateKey } from '@/lib/daily/format'
import { useDateFormats } from '@/lib/date-format'
import { useUiV3 } from '@/lib/fork-ui'
import { buildJournalEntries, relativeDay, type JournalEntry } from '@/lib/journal/journal-entries'
import { useMainPageOverlay } from '@/lib/sidebar-v3/main-page-overlay'
import { cn } from '@/lib/utils'
import useArticleStore from '@/stores/article'
import useDailySettingsStore from '@/stores/daily-settings'
import useVaultIndexStore from '@/stores/vault-index'
import { dayPickerLocale, openDailyNoteWithFeedback, useActiveDailyDate } from '../daily/daily-calendar'
import { V3MonthDayButton } from '../daily/sidebar-calendar'
import { JournalFootprint } from './journal-footprint'
import type { DayButtonProps } from 'react-day-picker'
import { SELECTED_RAISED, SIDEBAR_ROW } from '../sidebar-row'

const ICON_BUTTON = 'grid size-7 shrink-0 cursor-pointer place-items-center rounded-(--r-ctl) text-muted-ink outline-none hover:bg-hover hover:text-ink focus-visible:ring-1 focus-visible:ring-ink/60'

/** ALMNC-120 S4：日誌月曆的日格 32×28、圓角 6，在欄裡置中（側欄月曆仍是滿格）。 */
function JournalDayButton({ className, ...props }: DayButtonProps) {
  return <V3MonthDayButton {...props} className={cn(className, 'mx-auto w-8 rounded-(--r-ctl) text-xs')} />
}

export function JournalPage() {
  const isV3 = useUiV3()
  const open = useMainPageOverlay(state => state.page === 'journal')
  if (!isV3 || !open) return null
  return <JournalColumn />
}

function firstOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

function JournalColumn() {
  const t = useTranslations('sidebarV3')
  const tNav = useTranslations('today.calendarNav')
  const locale = useLocale()
  const dates = useDateFormats()
  const title = t('nav.journal')
  const hide = useMainPageOverlay(state => state.hide)

  useEffect(() => {
    if (!useDailySettingsStore.getState().initialized) void useDailySettingsStore.getState().initSettings().catch(() => undefined)
  }, [])
  const dailyFolder = useDailySettingsStore(state => state.dailyFolder)
  const dailyPattern = useDailySettingsStore(state => state.dailyPattern)
  const notes = useVaultIndexStore(state => state.notes)
  const revision = useVaultIndexStore(state => state.revision)
  const entries = useMemo(
    () => buildJournalEntries(notes.values(), dailyFolder, dailyPattern),
    // revision：索引就地更新 notes 時也要重算
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [notes, revision, dailyFolder, dailyPattern],
  )
  const withNote = useMemo(() => new Set(entries.map(entry => entry.key)), [entries])

  const activeFilePath = useArticleStore(state => state.activeFilePath)
  const activeDate = useActiveDailyDate()
  const activeKey = activeDate ? toDateKey(activeDate) : null
  // 今天 00:00（和月曆、清單的日期同一種）；開著日誌頁跨過午夜不重算，重開日誌頁就會更新
  const [today] = useState(() => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), now.getDate()) })
  const todayKey = toDateKey(today)
  const [selectedKey, setSelectedKey] = useState(() => activeKey ?? todayKey)
  const [month, setMonth] = useState(() => firstOfMonth(activeDate ?? today))

  // 從別處（檔案樹、前後篇快捷鍵）打開日誌時，選取與月曆跟著換
  useEffect(() => {
    if (!activeKey) return
    setSelectedKey(activeKey)
    setMonth(firstOfMonth(dateFromKey(activeKey)))
  }, [activeKey])

  const openFailed = tNav('openFailed')
  const openDay = (date: Date) => openDailyNoteWithFeedback(date, openFailed)
  const select = (date: Date) => {
    const key = toDateKey(date)
    setSelectedKey(key)
    if (withNote.has(key)) openDay(date)
  }

  const selectedDate = dateFromKey(selectedKey)
  // 索引還沒收到剛建立的檔案時，開著的那篇也算有日誌
  const selectedMissing = !withNote.has(selectedKey) && selectedKey !== activeKey
  const dayName = (date: Date) => `${dates.monthDay(date)} · ${dates.weekday(date)}`
  const entryMeta = (entry: JournalEntry) => {
    const relative = relativeDay(entry.date, today)
    const parts = [relative ? t(`journal.${relative}`) : dates.short(entry.date)]
    if (entry.tasksTotal > 0) parts.push(t('journal.tasks', { done: entry.tasksDone, total: entry.tasksTotal }))
    return parts.join(' · ')
  }

  return (
    <section
      data-focus-hide
      aria-label={title}
      className="relative flex h-full w-80 shrink-0 flex-col border-r border-line-soft bg-list"
      onKeyDown={event => {
        if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return
        event.preventDefault()
        hide()
      }}
    >
      {/* ALMNC-120 S4：欄頭 48、標題 15／600、計數 12 tabular 靠右（和筆記清單欄同一套） */}
      <header className="flex h-12 shrink-0 items-center gap-1 border-b border-line-soft pr-3 pl-4">
        <h1 className="min-w-0 flex-1 truncate text-ui-emphasis font-semibold text-ink">{title}</h1>
        <span className="min-w-6 shrink-0 text-right text-xs tabular-nums text-muted-ink" aria-label={t('count', { count: entries.length })}>{entries.length}</span>
        <button type="button" aria-label={t('journal.newToday')} title={t('journal.newToday')} className={ICON_BUTTON}
          onClick={() => { setSelectedKey(todayKey); setMonth(firstOfMonth(today)); openDay(today) }}>
          <Plus className="size-4" aria-hidden />
        </button>
        <button type="button" aria-label={t('journal.close')} title={t('journal.close')} aria-keyshortcuts="Escape" className={ICON_BUTTON} onClick={hide}>
          <X className="size-4" aria-hidden />
        </button>
      </header>

      <div role="group" aria-label={t('journal.calendar')} className="shrink-0 border-b border-line-soft px-4 pb-3">
        <div className="flex h-8 items-center gap-2">
          <DateNavArrow direction="previous" aria-label={tNav('prevMonth')} onClick={() => setMonth(current => new Date(current.getFullYear(), current.getMonth() - 1, 1))} />
          <DateNavReset className="min-w-0 flex-1 truncate bg-transparent font-semibold tabular-nums enabled:hover:bg-hover" title={tNav('today')} onClick={() => setMonth(firstOfMonth(today))}>
            {dates.month(month)}
          </DateNavReset>
          <DateNavArrow direction="next" aria-label={tNav('nextMonth')} onClick={() => setMonth(current => new Date(current.getFullYear(), current.getMonth() + 1, 1))} />
        </div>
        <Calendar
          mode="single"
          required
          locale={dayPickerLocale(locale)}
          weekStartsOn={1}
          month={month}
          onMonthChange={setMonth}
          selected={selectedDate}
          onSelect={date => { if (date) select(date) }}
          modifiers={{ hasNote: (date: Date) => withNote.has(toDateKey(date)) }}
          components={{ DayButton: JournalDayButton }}
          formatters={{ formatDay: dates.dayNumber }}
          labels={{
            labelDayButton: (date: Date) => withNote.has(toDateKey(date))
              ? t('journal.dayWithNote', { date: dates.full(date) })
              : dates.full(date),
          }}
          className="mt-1 w-full bg-transparent p-0 [--cell-size:--spacing(7)] [&_button[data-day]]:aspect-auto [&_button[data-day]]:h-7"
          classNames={{
            today: '',
            root: 'w-full',
            month_caption: 'hidden',
            nav: 'hidden',
            // 星期列 11／16、muted
            weekday: 'h-6 flex-1 text-ui-numeric leading-6 font-medium text-muted-ink select-none',
            week: 'mt-1 flex w-full',
            day: 'group/day relative h-7 w-full rounded-(--cell-radius) p-0 text-center select-none',
          }}
        />
      </div>

      {/* Fork（almanac ALMNC-111.4）：本週足跡放月曆下方，可收合 */}
      <JournalFootprint />

      {selectedMissing && (
        <div className="shrink-0 border-b border-line-soft px-4 py-3">
          <EmptyState
            icon={NotebookPen}
            text={t('journal.missing', { date: dayName(selectedDate) })}
            action={(
              <button type="button" onClick={() => openDay(selectedDate)} className={cn(SIDEBAR_ROW, 'bg-hover px-2 py-1 text-xs font-medium text-ink')}>
                {t('journal.create')}
              </button>
            )}
          />
        </div>
      )}

      {entries.length === 0 ? (
        <EmptyState icon={NotebookPen} text={t('journal.empty')} className="px-4 py-4" />
      ) : (
        <ul role="list" aria-label={t('journal.list')} className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pt-2 pb-2">
          {entries.map(entry => (
            <li key={entry.path} className="[content-visibility:auto] [contain-intrinsic-size:auto_64px]">
              <JournalRow
                entry={entry}
                name={dayName(entry.date)}
                meta={entryMeta(entry)}
                selected={entry.path === activeFilePath}
                onOpen={() => select(entry.date)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function JournalRow({ entry, name, meta, selected, onOpen }: {
  entry: JournalEntry
  name: string
  meta: string
  selected: boolean
  onOpen: () => void
}) {
  return (
    <button
      type="button"
      aria-current={selected ? 'true' : undefined}
      onClick={() => { if (!selected) onOpen() }}
      className={cn(SIDEBAR_ROW, 'flex w-full flex-col items-stretch gap-0.5 p-2 text-left text-ink', selected && ['bg-active', SELECTED_RAISED])}
    >
      {/* ALMNC-120 S4：標題 13／500、摘要與中繼 12，全部單行省略；文字左緣 8＋8＝16＝欄頭左緣 */}
      <span className="truncate text-ui-compact font-medium" title={name}>{name}</span>
      {entry.preview && <span className="truncate text-xs leading-4 text-muted-ink" title={entry.preview}>{entry.preview}</span>}
      <span className="truncate text-xs leading-4 text-muted-ink tabular-nums">{meta}</span>
    </button>
  )
}
