'use client'

// Fork（almanac ALMNC-119.4）：V3 主導覽「待辦事項」頁：全部任務一欄清單。
// 任務散在總覽、工作台、行事曆裡，這頁是唯一一處看到全部的地方；讀的是同一份 vault 索引（selectAllTasks），
// 所以側欄徽章（未完成任務數）、總覽、行事曆看到的同一筆任務一定一致。
// 分組：逾期、今天、7 天內、之後、沒有日期（顯示已完成時再加「已完成」）；頂部有搜尋與「顯示已完成」。
// 勾選與改日期都寫回原筆記（沿用今日頁的 use-today-actions）；點任務打開所在筆記。
import { useId, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Check } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Count } from '@/components/v3/count'
import { EmptyState } from '@/components/v3/empty-state'
import { SectionLabel } from '@/components/v3/section-label'
import { revealInFileTree } from '@/lib/daily/note-io'
import { useDateFormats } from '@/lib/date-format'
import { useMainPageOverlay } from '@/lib/sidebar-v3/main-page-overlay'
import { buildTodoList, type TodoGroup, type TodoRow } from '@/lib/todos/todos'
import { useMinuteNow } from '@/lib/use-minute-now'
import { cn } from '@/lib/utils'
import useArticleStore from '@/stores/article'
import useVaultIndexStore, { selectAllTasks } from '@/stores/vault-index'
import { PageHeader, PageSurface } from '../page-ui'
import { useTodayActions } from '../today/use-today-actions'
import { DuePicker } from './due-picker'

async function openNote(path: string) {
  useMainPageOverlay.getState().hide()
  try {
    await revealInFileTree(path)
  } catch {
    // 檔案樹定位失敗不影響打開筆記
  }
  await useArticleStore.getState().setActiveFilePath(path)
}

function TodoItem({ item, now, busy, onToggle, onReschedule }: {
  item: TodoRow
  now: Date
  busy: boolean
  onToggle: (item: TodoRow) => void
  onReschedule: (item: TodoRow, due: string) => void
}) {
  const t = useTranslations('todosV3')
  const todo = useTranslations('todayV3.todo')
  const dates = useDateFormats()
  const meta = item.meta
  const dateText = (date: string, time: string) => {
    const day = dates.short(new Date(`${date}T00:00:00`))
    return time ? `${day} ${time}` : day
  }
  const label = meta.kind === 'overdue' ? todo('overdue', { days: meta.days })
    : meta.kind === 'time' ? meta.time
      : meta.kind === 'date' ? dateText(meta.date, meta.time) : t('setDate')
  return (
    <li className="group flex min-h-10 items-center gap-1 pr-2 transition-colors duration-100 hover:bg-hover">
      <button
        type="button"
        role="checkbox"
        aria-checked={item.done}
        aria-label={todo(item.done ? 'uncheck' : 'check', { title: item.title })}
        disabled={busy}
        onClick={() => onToggle(item)}
        className="grid size-10 shrink-0 cursor-pointer place-items-center outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring/65 disabled:opacity-60"
      >
        <span className={cn('grid size-[15px] place-items-center rounded-(--r-kbd) border-[1.5px] transition-colors duration-100', item.done ? 'border-brand bg-brand text-brand-ink' : 'border-faint')}>
          {item.done && <Check className="size-2.5" strokeWidth={3} aria-hidden />}
        </span>
      </button>
      <button
        type="button"
        aria-label={t('open', { title: item.title })}
        onClick={() => void openNote(item.task.path)}
        className="flex min-h-10 min-w-0 flex-1 cursor-pointer flex-col justify-center text-left outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring/65"
      >
        <span className={cn('block w-full truncate text-sm text-ink', item.done && 'text-muted-ink line-through')}>{item.title}</span>
        <span className="block w-full truncate text-xs text-muted-ink">{item.source}</span>
      </button>
      <DuePicker
        title={item.title}
        due={item.task.due}
        now={now}
        busy={busy}
        label={label}
        className={cn(meta.kind === 'time' ? 'font-mono text-ui-numeric' : 'text-ui-compact', meta.kind === 'overdue' ? 'font-semibold text-ink' : 'text-muted-ink')}
        onPick={due => onReschedule(item, due)}
      />
    </li>
  )
}

function Group({ group, now, busy, onToggle, onReschedule }: {
  group: TodoGroup
  now: Date
  busy: ReadonlySet<string>
  onToggle: (item: TodoRow) => void
  onReschedule: (item: TodoRow, due: string) => void
}) {
  const t = useTranslations('todosV3')
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1.5">
      <SectionLabel className="px-1" trailing={<Count value={group.items.length + group.hidden} showZero />}>
        <h2 id={id}>{t(`groups.${group.id}`)}</h2>
      </SectionLabel>
      <ul aria-labelledby={id} className="divide-y divide-line-soft rounded-(--r-md) border border-line bg-bg">
        {group.items.map(item => (
          <TodoItem key={item.key} item={item} now={now} busy={busy.has(item.key)} onToggle={onToggle} onReschedule={onReschedule} />
        ))}
      </ul>
      {group.hidden > 0 && <p className="px-1 text-xs text-muted-ink">{t('doneHidden', { count: group.hidden })}</p>}
    </section>
  )
}

export function TodosPage() {
  const t = useTranslations('todosV3')
  const hide = useMainPageOverlay(state => state.hide)
  const now = useMinuteNow()
  const [showDone, setShowDone] = useState(false)
  const [query, setQuery] = useState('')
  const switchId = useId()
  const notes = useVaultIndexStore(state => state.notes)
  const revision = useVaultIndexStore(state => state.revision)
  const status = useVaultIndexStore(state => state.status)
  const tasks = useMemo(() => selectAllTasks({ notes, revision }), [notes, revision])
  const list = useMemo(() => buildTodoList(tasks, now, { showDone, query }), [tasks, now, showDone, query])
  const { busy, toggleTask, reschedule } = useTodayActions({ now, tasks })
  const onToggle = (item: TodoRow) => toggleTask(item.task, !item.done)
  const onReschedule = (item: TodoRow, due: string) => reschedule(item.task, due)

  const subtitle = list.overdueCount > 0
    ? t('subtitleOverdue', { count: list.openCount, overdue: list.overdueCount })
    : t('subtitle', { count: list.openCount })
  const searching = query.trim() !== ''
  const empty = tasks.length === 0 && status !== 'ready' && status !== 'error'
    ? t('loading')
    : searching ? t('emptySearch', { query: query.trim() })
      : t(showDone && tasks.length > 0 ? 'emptyDone' : 'empty')

  return (
    <PageSurface label={t('title')} onDismiss={hide} className="bg-bg text-ink">
      <PageHeader
        title={t('title')}
        subtitle={subtitle}
        onBack={hide}
        actions={(
          <div className="flex items-center gap-3">
            <Input
              type="search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder={t('search')}
              aria-label={t('search')}
              className="h-8 w-48 text-ui-compact"
            />
            <label htmlFor={switchId} className="flex cursor-pointer items-center gap-2 text-ui-compact text-muted-ink">
              <Switch id={switchId} size="sm" checked={showDone} onCheckedChange={setShowDone} />
              {t('showDone')}
            </label>
          </div>
        )}
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-6 pb-16" data-testid="todos">
        <div className="mx-auto flex w-full max-w-ui-reading flex-col gap-5" aria-label={t('list')} role="group">
          {list.groups.length === 0 && <EmptyState className="px-1" text={empty} />}
          {list.groups.map(group => (
            <Group key={group.id} group={group} now={now} busy={busy} onToggle={onToggle} onReschedule={onReschedule} />
          ))}
        </div>
      </div>
    </PageSurface>
  )
}
