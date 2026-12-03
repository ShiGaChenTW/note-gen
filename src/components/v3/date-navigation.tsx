'use client'

import type { ComponentProps } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

const FOCUS = 'outline-none focus-visible:ring-1 focus-visible:ring-ring'
const BUTTON = 'h-7 shrink-0 cursor-pointer rounded-(--r) transition-colors duration-100 disabled:cursor-default disabled:opacity-50'

export function DateNavArrow({ direction, className, ...props }: ComponentProps<'button'> & { direction: 'previous' | 'next' }) {
  const Icon = direction === 'previous' ? ChevronLeft : ChevronRight
  return (
    <button type="button" className={cn(BUTTON, FOCUS, 'grid size-7 place-items-center text-muted-ink enabled:hover:bg-hover enabled:hover:text-ink', className)} {...props}>
      <Icon className="size-4" aria-hidden />
    </button>
  )
}

export function DateNavReset({ className, ...props }: ComponentProps<'button'>) {
  return (
    <button type="button" className={cn(BUTTON, FOCUS, 'bg-hover px-2.5 text-ui-compact font-medium text-ink enabled:hover:bg-active', className)} {...props} />
  )
}

export function DateCell({ day, weekday, today, selected, hasContent, className, ...props }: Omit<ComponentProps<'button'>, 'children'> & {
  day: string
  weekday?: string
  today?: boolean
  selected?: boolean
  hasContent?: boolean
}) {
  return (
    <button
      type="button"
      aria-current={today ? 'date' : undefined}
      className={cn(
        'flex cursor-pointer flex-col items-center justify-center rounded-(--r) tabular-nums transition-colors duration-100',
        FOCUS,
        // ALMNC-120 S4（設計規範 v1.1，2026-12-03 Scott 定案 brand 可用於月曆選中日）：
        // 選中＝brand 實心＋brand-ink 字；今天＝1px brand 內框＋brand 字；有內容＝4px 點（顏色跟著字色）。
        selected
          ? 'bg-brand font-semibold text-brand-ink'
          : cn('hover:bg-hover', today ? 'font-semibold text-brand ring-1 ring-brand ring-inset' : 'text-muted-ink'),
        className,
      )}
      {...props}
    >
      {/* 上方留一個點的高度，數字才會在格子中間（有內容的點在下方）；今天改用內框標示，這個位置不上色 */}
      <span aria-hidden data-date-today className="mb-0.5 size-1 shrink-0" />
      <span data-date-number className={cn(selected || today ? 'font-semibold' : 'font-medium')}>{day}</span>
      {weekday && <span className="mt-0.5 text-xs leading-4">{weekday}</span>}
      <span aria-hidden data-date-content className={cn('mt-0.5 size-1 shrink-0 rounded-full', hasContent && 'bg-current')} />
    </button>
  )
}
