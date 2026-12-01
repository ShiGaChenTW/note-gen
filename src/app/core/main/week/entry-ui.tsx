'use client'

// ALMNC-119.2：行事曆各視圖共用的卡片樣式與讀屏名稱。
// V3 單色：待辦事項、事件、提案、已完成用「左側色條＋底色＋實線／虛線＋圖示」分，不靠彩色。
import { CalendarDays, Check, Sparkles, SquareCheckBig } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useCallback, type ComponentType } from 'react'
import { cn } from '@/lib/utils'
import { weekTime, type EntryKind, type WeekEntry } from '@/lib/week/model'

export const KIND_ICON: Record<EntryKind, ComponentType<{ className?: string }>> = {
  calendar: CalendarDays,
  task: SquareCheckBig,
  proposal: Sparkles,
}

export function EntryIcon({ entry, className }: { entry: WeekEntry, className?: string }) {
  const Icon = entry.done ? Check : KIND_ICON[entry.kind]
  return <Icon className={cn('shrink-0', className)} />
}

/** 卡片外觀：事件灰底＋淡色條、待辦事項白底＋深色條、提案虛線框、已完成淡掉並畫刪除線。 */
export function entryTone(entry: WeekEntry, selected: boolean): string {
  return cn(
    'border text-left outline-none focus-visible:ring-1 focus-visible:ring-ring',
    entry.kind === 'calendar' && 'border-line border-l-2 border-l-muted-ink bg-sunken',
    entry.kind === 'task' && 'border-line border-l-2 border-l-ink bg-bg',
    entry.kind === 'proposal' && 'border-dashed border-faint bg-transparent',
    entry.done && 'opacity-60',
    selected ? 'ring-1 ring-ink' : 'enabled:hover:bg-hover',
    'cursor-pointer',
  )
}

/** 這張卡在一天裡的時間文字；全天事件與沒排時間的任務回傳空字串。 */
export function entryTimeLabel(entry: WeekEntry & { start?: number, end?: number }): string {
  if (entry.start === undefined || entry.end === undefined) return entry.time ?? ''
  return `${weekTime(entry.start)}–${weekTime(entry.end)}`
}

/** 「事件：10:00–11:00 · 標題」：種類放在最前面，讀屏與測試都靠它分辨卡片。 */
export function useEntryLabel() {
  const t = useTranslations('week')
  return useCallback((entry: WeekEntry & { start?: number, end?: number }) => {
    const time = entryTimeLabel(entry) || (entry.kind === 'calendar' && entry.event?.allDay ? t('allDay') : '')
    const title = entry.title || t('untitledEvent')
    const description = time ? `${time} · ${title}` : title
    return t('entry', { kind: t(`kind.${entry.done ? 'done' : entry.kind}`), description })
  }, [t])
}
