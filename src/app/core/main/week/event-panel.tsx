'use client'

// ALMNC-119.2：行事曆右側的詳情面板。點事件、待辦事項或提案卡打開。
// 秘書提案：「秘書提案」與「你確認的」兩個時間框並排對照；接受沿用工作台、總覽共用的流程（useDecideActions），
// 行事曆沒開放存取等錯誤提示一樣（lib/timeslots/slot-error.ts）。
import { useEffect, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { useDateFormats } from '@/lib/date-format'
import { useDecisions } from '@/lib/decide/use-decisions'
import { slotEndLabel } from '@/lib/timeslots/model'
import { cn } from '@/lib/utils'
import { completeTask } from '@/lib/workbench/actions'
import { TASK_MINUTES, weekTime, type WeekEntry } from '@/lib/week/model'
import useCollectStore from '@/stores/collect'
import { useDecideActions } from '../decide/decide-parts'

const BUTTON = 'inline-flex h-8 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-(--r) border px-3 text-ui-compact font-medium outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50'
const PRIMARY = `${BUTTON} border-ink bg-ink text-bg enabled:hover:opacity-90`
const SECONDARY = `${BUTTON} border-line bg-bg text-ink enabled:hover:bg-hover`

function parseKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day)
}

function Row({ label, children }: { label: string, children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-ui-compact">
      <dt className="shrink-0 text-muted-ink">{label}</dt>
      <dd className="min-w-0 text-right font-medium tabular-nums">{children}</dd>
    </div>
  )
}

function TimeBox({ title, emphasis, children }: { title: string, emphasis?: boolean, children: ReactNode }) {
  return (
    <section aria-label={title} className={cn('flex flex-col gap-1.5 rounded-(--r-md) border p-3', emphasis ? 'border-ink' : 'border-line bg-sunken')}>
      <h3 className="text-ui-compact font-semibold">{title}</h3>
      <dl className="flex flex-col gap-1">{children}</dl>
    </section>
  )
}

function eventSlot(entry: WeekEntry, allDay: string): { slot: string, minutes: number | null } {
  const event = entry.event
  if (event) {
    if (event.allDay) return { slot: allDay, minutes: null }
    const from = new Date(event.start)
    const to = new Date(event.end)
    const time = (date: Date) => weekTime(date.getHours() * 60 + date.getMinutes())
    return { slot: `${time(from)}–${time(to)}`, minutes: Math.round((event.end - event.start) / 60_000) }
  }
  if (entry.time) return { slot: `${entry.time}–${slotEndLabel(entry.time)}`, minutes: TASK_MINUTES }
  return { slot: '—', minutes: null }
}

export function EventPanel({ entry, onClose, onSelect }: {
  entry: WeekEntry
  onClose: () => void
  onSelect: (key: string) => void
}) {
  const t = useTranslations('week')
  const undoT = useTranslations('decide')
  const dates = useDateFormats()
  const decisions = useDecisions()
  const decide = useDecideActions()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(entry.time ?? '')
  const [completing, setCompleting] = useState(false)
  const item = entry.kind === 'proposal' ? decisions.find(decision => decision.key === entry.decisionKey) : undefined
  const busy = decide.busy === item?.key || completing

  // 換到另一張卡就從頭來：不帶著上一張的改時間狀態。
  useEffect(() => {
    setEditing(false)
    setDraft(entry.time ?? '')
  }, [entry.key, entry.time])

  const date = dates.full(parseKey(entry.date))
  const original = eventSlot(entry, t('allDay'))
  const chosen = editing && draft ? { slot: `${draft}–${slotEndLabel(draft)}`, minutes: TASK_MINUTES } : original
  const duration = (minutes: number | null) => minutes === null ? '—' : t('panel.durationMinutes', { count: minutes })

  async function accept() {
    if (!item || item.ref.source !== 'collect') return
    const { itemId, proposalId } = item.ref
    const changed = editing && draft !== '' && draft !== entry.time
    const collect = useCollectStore.getState()
    const proposal = () => useCollectStore.getState().items.find(it => it.id === itemId)?.proposals.find(p => p.id === proposalId)
    const slot = proposal()?.slot
    if (changed) collect.edit(itemId, proposalId, { time: draft })
    await decide.accept(item)
    const after = proposal()
    if (after?.status === 'wait') {
      // 接受沒成功（時段已被占走、行事曆沒開放存取…）：提案還在，改過的時間還原成秘書提的。
      if (changed) useCollectStore.getState().edit(itemId, proposalId, { time: entry.time ?? '' })
    } else if (slot) {
      // 接受成功：提案變成一般的待辦事項卡，面板跟過去。
      onSelect(`task:${slot.path}:${slot.line}`)
    }
  }

  async function complete() {
    if (!entry.task) return
    setCompleting(true)
    try {
      const undo = await completeTask(entry.task)
      toast.success(t('panel.completed', { title: entry.title }), undo
        ? { action: { label: undoT('undo'), onClick: () => void undo() } }
        : undefined)
    } catch (error) {
      console.error('[calendar] complete task failed:', error)
      toast.error(t('panel.completeFailed'))
    } finally {
      setCompleting(false)
    }
  }

  const status = entry.kind === 'calendar' ? 'event'
    : entry.kind === 'proposal' ? 'proposal'
      : entry.done ? 'done' : entry.time ? 'scheduled' : 'unscheduled'

  return (
    <aside role="complementary" aria-label={t('panel.label')} className="flex w-[340px] shrink-0 flex-col border-l border-line bg-bg">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-line px-4">
        <h2 className="text-sm font-semibold">{t('panel.label')}</h2>
        <button type="button" aria-label={t('panel.close')} className="grid size-7 cursor-pointer place-items-center rounded-(--r-kbd) text-muted-ink outline-none hover:bg-hover hover:text-ink focus-visible:ring-1 focus-visible:ring-ring" onClick={onClose}>
          <X className="size-4" aria-hidden />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <span className="self-start rounded-(--r-kbd) bg-hover px-2 py-0.5 text-ui-compact font-medium">{t(`panel.status.${status}`)}</span>
        <div className="flex flex-col gap-1">
          <p className="text-xs text-muted-ink">{t('panel.title')}</p>
          <p className="text-lg font-semibold leading-snug break-words">{entry.title || t('untitledEvent')}</p>
        </div>
        <dl className="flex flex-col gap-1.5">
          <Row label={t('panel.type')}>{t(`kind.${entry.kind}`)}</Row>
          {entry.kind === 'proposal' && <Row label={t('panel.scheduler')}>{t('panel.secretary')}</Row>}
          {entry.event?.calendar && <Row label={t('panel.calendarName')}>{entry.event.calendar}</Row>}
          {entry.task && <Row label={t('panel.file')}><span className="break-all">{entry.task.path.split('/').pop()?.replace(/\.md$/i, '')}</span></Row>}
        </dl>

        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-ink">{t('panel.time')}</p>
          {entry.kind === 'proposal' ? (
            <>
              <TimeBox title={t('panel.secretaryProposal')}>
                <Row label={t('panel.date')}>{date}</Row>
                <Row label={t('panel.slot')}>{original.slot}</Row>
                <Row label={t('panel.duration')}>{duration(original.minutes)}</Row>
              </TimeBox>
              <TimeBox title={t('panel.confirmed')} emphasis>
                <Row label={t('panel.date')}>{date}</Row>
                {editing && (
                  <Row label={t('panel.startTime')}>
                    <Input type="time" step={900} aria-label={t('panel.startTime')} value={draft} onChange={event => setDraft(event.target.value)} className="ml-auto h-7 w-28 rounded-(--r) text-ui-compact tabular-nums" />
                  </Row>
                )}
                <Row label={t('panel.slot')}>{chosen.slot}</Row>
                <Row label={t('panel.duration')}>{duration(chosen.minutes)}</Row>
              </TimeBox>
            </>
          ) : (
            <TimeBox title={t('panel.time')}>
              <Row label={t('panel.date')}>{date}</Row>
              <Row label={t('panel.slot')}>{original.slot}</Row>
              <Row label={t('panel.duration')}>{duration(original.minutes)}</Row>
            </TimeBox>
          )}
        </div>
        {entry.kind === 'calendar' && <p className="text-ui-compact text-muted-ink">{t('panel.readOnly')}</p>}
      </div>

      {entry.kind === 'proposal' && item && (
        <div className="flex shrink-0 flex-wrap gap-2 border-t border-line p-3">
          <button type="button" className={PRIMARY} disabled={busy || (editing && !draft)} onClick={() => void accept()}>{t('panel.accept')}</button>
          <button type="button" className={SECONDARY} disabled={busy} onClick={() => { setEditing(value => !value); setDraft(entry.time ?? '') }}>
            {editing ? t('panel.keepTime') : t('panel.changeTime')}
          </button>
          <button type="button" className={SECONDARY} disabled={busy} onClick={() => void decide.reject(item)}>{t('panel.reject')}</button>
        </div>
      )}
      {entry.kind === 'task' && !entry.done && entry.task && (
        <div className="flex shrink-0 gap-2 border-t border-line p-3">
          <button type="button" className={PRIMARY} disabled={busy} onClick={() => void complete()}>{t('panel.complete')}</button>
        </div>
      )}
    </aside>
  )
}
