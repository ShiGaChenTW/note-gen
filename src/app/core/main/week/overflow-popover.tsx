'use client'

// 「+N」：同時段太擠、或月視圖一天項目太多時，把放不下的卡片收進一個可以點開的清單。
import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import type { WeekEntry } from '@/lib/week/model'
import { EntryIcon, useEntryLabel } from './entry-ui'

export function OverflowPopover({ entries, label, className, style, onSelect, children }: {
  entries: readonly WeekEntry[]
  label: string
  className?: string
  style?: React.CSSProperties
  onSelect: (key: string) => void
  children: ReactNode
}) {
  const t = useTranslations('week')
  const entryLabel = useEntryLabel()
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label={label} className={cn('cursor-pointer rounded border border-dashed border-faint bg-bg px-1 text-ui-numeric text-muted-ink outline-none hover:bg-hover hover:text-ink focus-visible:ring-1 focus-visible:ring-ring', className)} style={style}>
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 gap-0.5 p-1" aria-label={t('overflowList')}>
        {entries.map(entry => (
          <button
            key={entry.key}
            type="button"
            aria-label={entryLabel(entry)}
            className="flex w-full cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-left text-ui-compact outline-none hover:bg-hover focus-visible:ring-1 focus-visible:ring-ring"
            onClick={() => onSelect(entry.key)}
          >
            <EntryIcon entry={entry} className="size-3 text-muted-ink" />
            <span className="min-w-0 truncate">{entry.title || t('untitledEvent')}</span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  )
}
