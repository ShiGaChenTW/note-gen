'use client'

// 事件視圖：依日期分組的清單，只列有東西的日子。
import { useTranslations } from 'next-intl'
import { useDateFormats } from '@/lib/date-format'
import { cn } from '@/lib/utils'
import { orderedDayEntries, type WeekPlanDay } from '@/lib/week/model'
import { EntryIcon, entryTimeLabel, entryTone, useEntryLabel } from './entry-ui'

export function EventList({ days, today, selectedKey, onSelect }: {
  days: WeekPlanDay[]
  today: string
  selectedKey: string | null
  onSelect: (key: string) => void
}) {
  const t = useTranslations('week')
  const dates = useDateFormats()
  const entryLabel = useEntryLabel()
  const groups = days.map(day => ({ day, entries: orderedDayEntries(day) })).filter(group => group.entries.length > 0)

  if (!groups.length) return <p className="px-5 py-4 text-ui-compact text-muted-ink">{t('listEmpty')}</p>
  return (
    <div className="flex flex-col gap-4 px-5 py-4">
      {groups.map(({ day, entries }) => (
        <section key={day.key} aria-label={dates.full(day.date)} className="flex flex-col gap-1.5">
          <h2 className={cn('flex items-center gap-2 text-sm font-semibold text-ink', day.key === today && 'underline decoration-2 underline-offset-4')}>
            <time dateTime={day.key}>{dates.full(day.date)}</time>
            {day.key === today && <span className="rounded-(--r-kbd) bg-ink px-1.5 text-ui-numeric font-semibold text-bg">{t('today')}</span>}
          </h2>
          <ul className="flex flex-col gap-1">
            {entries.map(entry => {
              const selected = selectedKey === entry.key
              const time = entryTimeLabel(entry) || (entry.kind === 'calendar' && entry.event?.allDay ? t('allDay') : '')
              return (
                <li key={entry.key}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-label={entryLabel(entry)}
                    className={cn('flex w-full items-center gap-3 rounded px-2.5 py-1.5 text-ui-compact', entryTone(entry, selected))}
                    onClick={() => onSelect(entry.key)}
                  >
                    <span className="w-24 shrink-0 font-mono text-ui-numeric text-muted-ink">{time}</span>
                    <EntryIcon entry={entry} className="size-3.5 text-muted-ink" />
                    <span className={cn('min-w-0 flex-1 truncate font-medium', entry.done && 'line-through')}>{entry.title || t('untitledEvent')}</span>
                    {entry.event?.calendar && <span className="shrink-0 text-xs text-faint">{entry.event.calendar}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
