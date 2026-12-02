'use client'

// Fork（almanac ALMNC-119.4）：待辦事項頁每列右側的「改日期」。點日期打開小選單：今天／明天／下週一，或在月曆上選一天；
// 選了就寫回原筆記的 📅（只改日期，⏰ 時間照舊）。
import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Calendar } from '@/components/ui/calendar'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { dateKey } from '@/lib/today/today-model'
import { cn } from '@/lib/utils'
import { dayPickerLocale } from '../daily/daily-calendar'

const QUICK = 'min-h-7 cursor-pointer rounded-(--r) border border-line px-2 text-ui-compact text-muted-ink outline-none hover:bg-hover hover:text-ink focus-visible:ring-1 focus-visible:ring-ring'

function parseKey(key: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : undefined
}

function nextMonday(now: Date): Date {
  const ahead = (8 - now.getDay()) % 7 || 7
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead)
}

export function DuePicker({ title, due, now, busy, className, label, onPick }: {
  title: string
  /** YYYY-MM-DD；沒排日期為空字串。 */
  due: string
  now: Date
  busy: boolean
  className?: string
  /** 觸發鈕上顯示的文字（逾期天數、時間、日期或「排日期」）。 */
  label: string
  onPick: (due: string) => void
}) {
  const t = useTranslations('todosV3')
  const locale = useLocale()
  const [open, setOpen] = useState(false)
  const selected = parseKey(due)
  const pick = (date: Date) => {
    setOpen(false)
    onPick(dateKey(date))
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={busy}
          aria-label={t('changeDate', { title })}
          className={cn('min-h-7 shrink-0 cursor-pointer rounded-(--r) px-2 text-right tabular-nums outline-none hover:bg-hover hover:text-ink focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-default disabled:opacity-60', className)}
        >
          {label}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto gap-2 p-2">
        <div className="flex gap-2">
          <button type="button" className={QUICK} onClick={() => pick(now)}>{t('picker.today')}</button>
          <button type="button" className={QUICK} onClick={() => pick(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))}>{t('picker.tomorrow')}</button>
          <button type="button" className={QUICK} onClick={() => pick(nextMonday(now))}>{t('picker.nextMonday')}</button>
        </div>
        <Calendar
          mode="single"
          aria-label={t('picker.calendar')}
          locale={dayPickerLocale(locale)}
          weekStartsOn={1}
          defaultMonth={selected ?? now}
          selected={selected}
          onSelect={date => { if (date) pick(date) }}
          className="p-0"
        />
      </PopoverContent>
    </Popover>
  )
}
