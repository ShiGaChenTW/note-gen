'use client'

// 月視圖：月曆格，每天列前幾筆，其餘收進「+N」。點日期數字切到那一天的日視圖。
import { useTranslations } from 'next-intl'
import { useDateFormats } from '@/lib/date-format'
import { cn } from '@/lib/utils'
import { orderedDayEntries, type WeekPlanDay } from '@/lib/week/model'
import { EntryIcon, entryTone, useEntryLabel } from './entry-ui'
import { OverflowPopover } from './overflow-popover'

const PER_DAY = 3

export function MonthGrid({ days, month, today, selectedKey, onSelect, onOpenDay }: {
  days: WeekPlanDay[]
  /** 目前日期所在的月份（0–11）：其他月份的格子淡掉。 */
  month: number
  today: string
  selectedKey: string | null
  onSelect: (key: string) => void
  onOpenDay: (date: Date) => void
}) {
  const t = useTranslations('week')
  const dates = useDateFormats()
  const entryLabel = useEntryLabel()

  return (
    <div className="grid min-w-[840px] grid-cols-7 border-l border-line">
      {days.slice(0, 7).map(day => (
        <div key={day.key} aria-hidden className="sticky top-0 z-10 border-r border-b border-line bg-bg py-2 text-center text-sm text-muted-ink">
          {dates.weekday(day.date)}
        </div>
      ))}
      {days.map(day => {
        const entries = orderedDayEntries(day)
        const shown = entries.length > PER_DAY ? entries.slice(0, PER_DAY - 1) : entries
        const rest = entries.slice(shown.length)
        const isToday = day.key === today
        const inMonth = day.date.getMonth() === month
        return (
          <section
            key={day.key}
            aria-label={t('dayCell', { date: dates.full(day.date), count: entries.length })}
            className={cn('flex min-h-28 min-w-0 flex-col gap-0.5 border-r border-b border-line p-1', isToday && 'bg-panel', !inMonth && 'text-faint')}
          >
            <button
              type="button"
              aria-current={isToday ? 'date' : undefined}
              aria-label={t('openDay', { date: dates.full(day.date) })}
              className={cn(
                'inline-flex size-6 cursor-pointer items-center justify-center self-start rounded-full text-ui-compact tabular-nums outline-none hover:bg-hover focus-visible:ring-1 focus-visible:ring-ring',
                isToday && 'bg-ink font-semibold text-bg hover:bg-ink',
                !isToday && inMonth && 'text-ink',
              )}
              onClick={() => onOpenDay(day.date)}
            >
              {dates.dayNumber(day.date)}
            </button>
            <ul className="flex min-w-0 flex-col gap-0.5">
              {shown.map(entry => {
                const selected = selectedKey === entry.key
                return (
                  <li key={entry.key} className="min-w-0">
                    <button
                      type="button"
                      aria-pressed={selected}
                      aria-label={entryLabel(entry)}
                      title={entry.title || t('untitledEvent')}
                      className={cn('flex w-full items-center gap-1 rounded px-1 py-0.5 text-ui-compact', entryTone(entry, selected))}
                      onClick={() => onSelect(entry.key)}
                    >
                      <EntryIcon entry={entry} className="size-3 text-muted-ink" />
                      <span className={cn('min-w-0 truncate', entry.done && 'line-through')}>{entry.title || t('untitledEvent')}</span>
                    </button>
                  </li>
                )
              })}
              {rest.length > 0 && (
                <li>
                  <OverflowPopover entries={rest} label={t('moreInDay', { date: dates.full(day.date), count: rest.length })} className="w-full border-transparent bg-transparent text-left" onSelect={onSelect}>
                    {t('more', { count: rest.length })}
                  </OverflowPopover>
                </li>
              )}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
