'use client'

// Fork（almanac ALMNC-111.4）：日誌頁看「今天」的日誌時，編輯區上方的焦點面板（Classic 今天頁的焦點、打卡、帶入昨天搬過來）。
// - 唯一要務、三件 MIT：直接在面板裡改，離開欄位或按 Enter 寫進今天的日誌（setFocusItem，格式和 Classic 讀的同一套），Esc 放棄。
// - 早晨啟動／整日復盤：寫 `morning:: done`／`reviewed:: done`（stampToday），打過就停用。
// - 昨天日誌有未完成任務時，一行提示＋「帶入今天」（carryYesterdayTasks）。
// 看其他日期時不顯示：這三件事都只寫今天的日誌，過去的日子沒有可做的動作；那天的焦點直接在編輯器裡看得到。
import { useEffect, useState } from 'react'
import { ArrowDownToLine, Check, Moon, Sun, Target } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { dailyNotePath, toDateKey } from '@/lib/daily/format'
import type { DailyMit } from '@/lib/daily/daily-note'
import { useUiV3 } from '@/lib/fork-ui'
import { useMainPageOverlay } from '@/lib/sidebar-v3/main-page-overlay'
import { useCarryable, useDailyNote, useNow } from '@/lib/today/use-today-note'
import { cn } from '@/lib/utils'
import useDailySettingsStore from '@/stores/daily-settings'
import useVaultIndexStore from '@/stores/vault-index'
import type { TaskRef } from '@/lib/vault-index/index-core'
import { useActiveDailyDate } from '../daily/daily-calendar'
import { useTodayActions } from '../today/use-today-actions'

const NO_TASKS: readonly TaskRef[] = []
const MIT_SLOTS = 3

const ACTION_BUTTON = 'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-(--r-ctl) border border-line px-2 text-xs font-medium text-ink outline-none hover:bg-hover focus-visible:ring-1 focus-visible:ring-ink/60 disabled:cursor-default disabled:text-muted-ink disabled:hover:bg-transparent'
const FIELD = 'h-7 min-w-0 flex-1 rounded-(--r-ctl) border border-transparent bg-transparent px-1.5 text-ui-compact text-ink outline-none placeholder:text-faint hover:border-line-soft focus:border-line focus-visible:ring-1 focus-visible:ring-ink/60'

export function JournalFocusPanel() {
  const isV3 = useUiV3()
  const open = useMainPageOverlay(state => state.page === 'journal')
  const activeDate = useActiveDailyDate()
  const now = useNow()
  if (!isV3 || !open || !activeDate || toDateKey(activeDate) !== toDateKey(now)) return null
  return <FocusPanel now={now} />
}

function FocusPanel({ now }: { now: Date }) {
  const t = useTranslations('today')
  const dailyFolder = useDailySettingsStore(state => state.dailyFolder)
  const dailyPattern = useDailySettingsStore(state => state.dailyPattern)
  const path = dailyNotePath(now, dailyFolder, dailyPattern)
  const mtime = useVaultIndexStore(state => state.notes.get(path)?.mtime ?? 0)
  const revision = useVaultIndexStore(state => state.revision)
  const dailyNote = useDailyNote(path, mtime)
  const carryable = useCarryable(now, revision)
  const { busy, stamp, carry, setFocus } = useTodayActions({ now, tasks: NO_TASKS })

  const mits = dailyNote?.mits ?? []
  const mitDone = mits.filter(mit => mit.done).length
  const morning = dailyNote?.morning ?? false
  const reviewed = dailyNote?.reviewed ?? false

  return (
    <section aria-label={t('focus.label')} className="shrink-0 border-b border-line-soft bg-bg px-4 py-2.5">
      <div className="flex items-center gap-2">
        <Target className="size-4 shrink-0 text-muted-ink" aria-hidden />
        <span className="shrink-0 text-xs font-medium text-muted-ink">{t('oneThing')}</span>
        <FocusField
          label={t('oneThing')}
          placeholder={t('focus.oneThingPlaceholder')}
          value={dailyNote?.oneThing?.text ?? ''}
          disabled={busy.has('focus:one')}
          className="font-medium"
          onCommit={text => setFocus({ kind: 'oneThing' }, text)}
        />
        <button
          type="button"
          className={ACTION_BUTTON}
          disabled={morning || busy.has('morning')}
          aria-label={morning ? t('morningDone') : t('morning')}
          title={morning ? t('morningDone') : t('morning')}
          onClick={() => stamp('morning')}
        >
          {morning ? <Check className="size-3.5" aria-hidden /> : <Sun className="size-3.5" aria-hidden />}{t('morning')}
        </button>
        <button
          type="button"
          className={ACTION_BUTTON}
          disabled={reviewed || busy.has('review')}
          aria-label={reviewed ? t('reviewDone') : t('review')}
          title={reviewed ? t('reviewDone') : t('review')}
          onClick={() => stamp('review')}
        >
          {reviewed ? <Check className="size-3.5" aria-hidden /> : <Moon className="size-3.5" aria-hidden />}{t('review')}
        </button>
      </div>

      <div role="group" aria-label={t('mits', { done: mitDone, total: mits.length })} className="mt-1.5 flex items-center gap-2">
        <span className="w-4 shrink-0" aria-hidden />
        <span className="shrink-0 text-xs font-medium tabular-nums text-muted-ink">{t('mits', { done: mitDone, total: mits.length })}</span>
        <div className="grid min-w-0 flex-1 grid-cols-3 gap-1">
          {Array.from({ length: MIT_SLOTS }, (_, index) => (
            <MitField
              key={index}
              index={index}
              mit={mits[index]}
              disabled={busy.has(`focus:mit:${index}`)}
              onCommit={text => setFocus({ kind: 'mit', index }, text)}
            />
          ))}
        </div>
      </div>

      {carryable > 0 && (
        <div className="mt-1.5 flex items-center gap-2 text-ui-compact text-ink">
          <ArrowDownToLine className="size-4 shrink-0 text-muted-ink" aria-hidden />
          <p className="min-w-0 flex-1 truncate">{t('carry.prompt', { count: carryable })}</p>
          <button type="button" className={ACTION_BUTTON} disabled={busy.has('carry')} onClick={carry}>
            {t('carry.action')}
          </button>
        </div>
      )}
    </section>
  )
}

function MitField({ index, mit, disabled, onCommit }: {
  index: number
  mit: DailyMit | undefined
  disabled: boolean
  onCommit: (text: string) => Promise<boolean>
}) {
  const t = useTranslations('today')
  const n = index + 1
  return (
    <div className="flex min-w-0 items-center gap-1">
      <span
        className={cn('grid size-4 shrink-0 place-items-center rounded-sm border', mit?.done ? 'border-ink bg-ink text-invert-ink' : 'border-line-strong')}
        role="img"
        aria-label={mit?.done ? t('focus.mitDone', { n }) : t('focus.mitOpen', { n })}
      >
        {mit?.done && <Check className="size-3" aria-hidden />}
      </span>
      <FocusField
        label={t('focus.mitLabel', { n })}
        placeholder={t('focus.mitPlaceholder', { n })}
        value={mit?.text ?? ''}
        disabled={disabled}
        className={cn(mit?.done && 'text-muted-ink line-through')}
        onCommit={onCommit}
      />
    </div>
  )
}

/** 離開欄位或 Enter 寫入，Esc 還原；寫入沒成功（或沒有變動）時回到日誌裡的內容。 */
function FocusField({ label, placeholder, value, disabled, className, onCommit }: {
  label: string
  placeholder: string
  value: string
  disabled: boolean
  className?: string
  onCommit: (text: string) => Promise<boolean>
}) {
  const [draft, setDraft] = useState(value)
  useEffect(() => { setDraft(value) }, [value])

  const commit = () => {
    if (draft.trim() === value.trim()) return
    void onCommit(draft).then(written => { if (!written) setDraft(value) })
  }

  return (
    <input
      type="text"
      aria-label={label}
      title={draft || undefined}
      placeholder={placeholder}
      value={draft}
      disabled={disabled}
      onChange={event => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return
        if (event.key === 'Enter') {
          event.preventDefault()
          event.currentTarget.blur()
        } else if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          setDraft(value)
          // 先還原再離開，blur 時就不會寫入
          const input = event.currentTarget
          requestAnimationFrame(() => input.blur())
        }
      }}
      className={cn(FIELD, className)}
    />
  )
}
