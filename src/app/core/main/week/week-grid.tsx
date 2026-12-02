'use client'

// 週視圖與日視圖共用的時間格：全天列、今天欄標示、現在時間線、重疊並排。
import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useDateFormats } from '@/lib/date-format'
import { cn } from '@/lib/utils'
import { packWeekEntries, weekTime, type WeekPlanDay } from '@/lib/week/model'
import { EntryIcon, entryTimeLabel, entryTone, useEntryLabel } from './entry-ui'
import { OverflowPopover } from './overflow-popover'

const HOUR_HEIGHT = 64
const GUTTER = 48
/** 一欄裡一張卡最窄還讀得到字的寬度；欄寬量不到時（例如測試環境）用預設的欄數。 */
const MIN_LANE_PX = 56

function useColumnLanes(columns: number) {
  const [width, setWidth] = useState<number>()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = ref.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  const measured = width ? Math.floor((width - GUTTER) / columns / MIN_LANE_PX) : undefined
  return { ref, maxLanes: Math.max(2, Math.min(6, measured ?? (columns === 1 ? 4 : 2))) }
}

export function WeekGrid({ days, today, now, selectedKey, onSelect }: {
  days: WeekPlanDay[]
  today: string
  now: Date
  selectedKey: string | null
  onSelect: (key: string) => void
}) {
  const t = useTranslations('week')
  const dates = useDateFormats()
  const entryLabel = useEntryLabel()
  const { ref, maxLanes } = useColumnLanes(days.length)
  const nowRef = useRef<HTMLSpanElement>(null)
  // 打開週／日視圖時把「現在」帶進畫面，不用從 06:00 往下捲。
  useEffect(() => { nowRef.current?.scrollIntoView?.({ block: 'center' }) }, [])
  const gridStart = Math.min(6, ...days.map(day => Math.floor((day.timed[0]?.start ?? 360) / 60)))
  const hours = Array.from({ length: 24 - gridStart }, (_, index) => gridStart + index)
  const hasUntimed = days.some(day => day.untimed.length > 0)
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  const nowTop = (nowMinutes / 60 - gridStart) * HOUR_HEIGHT
  const showNow = days.some(day => day.key === today) && nowMinutes >= gridStart * 60
  const nowLabel = weekTime(nowMinutes)

  return (
    <div ref={ref} className="grid" style={{ gridTemplateColumns: `${GUTTER}px repeat(${days.length}, minmax(0, 1fr))`, minWidth: days.length > 1 ? 600 : undefined }}>
      <div className="sticky top-0 z-20 border-b border-line bg-bg" />
      {days.map(day => (
        <div key={day.key} aria-current={day.key === today ? 'date' : undefined} className={cn(
          'sticky top-0 z-20 flex items-center justify-center gap-2 border-t-2 border-b border-l border-line border-t-transparent bg-bg py-2.5 text-sm text-muted-ink',
          day.key === today && 'border-t-ink bg-panel font-semibold text-ink',
        )}>
          <span>{dates.weekday(day.date)}</span>{' '}
          <time dateTime={day.key} className="tabular-nums">{dates.dayNumber(day.date)}</time>
        </div>
      ))}
      {hasUntimed && <>
        <div className="flex items-start justify-end border-b border-line px-1.5 py-2 text-ui-numeric text-muted-ink">{t('allDay')}</div>
        {days.map(day => (
          <ul key={day.key} aria-label={`${t('allDay')} ${day.key}`} className={cn('space-y-1 border-b border-l border-line px-1 py-1.5', day.key === today && 'bg-panel')}>
            {day.untimed.map(entry => (
              <li key={entry.key}>
                <button
                  type="button"
                  aria-pressed={selectedKey === entry.key}
                  aria-label={entryLabel(entry)}
                  title={entry.title || t('untitledEvent')}
                  className={cn('flex w-full items-center gap-1 rounded px-1.5 py-1 text-ui-compact', entryTone(entry, selectedKey === entry.key))}
                  onClick={() => onSelect(entry.key)}
                >
                  <EntryIcon entry={entry} className="size-3 text-muted-ink" />
                  <span className={cn('min-w-0 truncate font-medium', entry.done && 'line-through')}>{entry.title || t('untitledEvent')}</span>
                </button>
              </li>
            ))}
          </ul>
        ))}
      </>}
      <div className="relative font-mono text-ui-numeric text-muted-ink">
        <div aria-hidden>
          {hours.map(hour => <div key={hour} className="pt-0.5 pr-2 text-right" style={{ height: HOUR_HEIGHT }}>{weekTime(hour * 60)}</div>)}
        </div>
        {showNow && (
          <span ref={nowRef} role="img" aria-label={t('now', { time: nowLabel })} className="absolute right-1 z-10 -translate-y-1/2 rounded-(--r-kbd) bg-ink px-1 font-semibold text-bg" style={{ top: nowTop }}>
            {nowLabel}
          </span>
        )}
      </div>
      {days.map(day => {
        const isToday = day.key === today
        return (
          <section key={day.key} aria-label={day.key} className={cn('relative border-l border-line', isToday && 'bg-panel')}>
            <div aria-hidden>{hours.map(hour => <div key={hour} className="border-b border-line-soft" style={{ height: HOUR_HEIGHT }} />)}</div>
            {showNow && <div aria-hidden className={cn('pointer-events-none absolute inset-x-0 z-10 h-px', isToday ? 'bg-ink' : 'border-t border-dashed border-faint')} style={{ top: nowTop }} />}
            {packWeekEntries(day.timed, maxLanes).map(entry => {
              const style = {
                top: (entry.start / 60 - gridStart) * HOUR_HEIGHT,
                height: (entry.visualEnd - entry.start) / 60 * HOUR_HEIGHT,
                left: `calc(${entry.lane / entry.lanes * 100}% + 2px)`,
                width: `calc(${100 / entry.lanes}% - 4px)`,
              }
              if (entry.overflow) {
                return (
                  <OverflowPopover
                    key={entry.key}
                    entries={entry.overflow}
                    label={t('overflow', { count: entry.overflow.length })}
                    className="absolute z-[1] text-center"
                    style={style}
                    onSelect={onSelect}
                  >
                    {t('more', { count: entry.overflow.length })}
                  </OverflowPopover>
                )
              }
              const selected = selectedKey === entry.key
              const time = entryTimeLabel(entry)
              return (
                <button
                  key={entry.key}
                  type="button"
                  aria-pressed={selected}
                  aria-label={entryLabel(entry)}
                  title={`${time} · ${entry.title || t('untitledEvent')}`}
                  className={cn('absolute overflow-hidden rounded px-1 py-0.5 text-ui-compact leading-[14px]', entryTone(entry, selected))}
                  style={style}
                  onClick={() => onSelect(entry.key)}
                >
                  <span className="flex items-center gap-1">
                    <EntryIcon entry={entry} className="size-3 text-muted-ink" />
                    <span className={cn('min-w-0 truncate font-semibold', entry.done && 'line-through')}>{entry.title || t('untitledEvent')}</span>
                  </span>
                  <span className="block truncate font-mono text-ui-numeric leading-3 text-muted-ink">{time}</span>
                </button>
              )
            })}
          </section>
        )
      })}
    </div>
  )
}
