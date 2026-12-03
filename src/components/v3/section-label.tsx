import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function SectionLabel({
  as: Tag = 'div', children, trailing, underline, latin, className,
}: {
  as?: 'div' | 'span' | 'h2' | 'h3'
  children?: ReactNode
  trailing?: ReactNode
  underline?: boolean
  latin?: boolean
  className?: string
}) {
  return (
    // ALMNC-120 S7（設計規範 v1.1）：區段標題 11px／16 行高／500，不設字距；latin 只轉大寫
    <Tag className={cn('flex min-w-0 items-center justify-between gap-2 text-ui-numeric font-medium text-muted-ink', underline && 'border-b border-line pb-1.5', className)}>
      <span className={cn('min-w-0 tracking-normal', latin && 'uppercase')}>{children}</span>
      {trailing}
    </Tag>
  )
}
