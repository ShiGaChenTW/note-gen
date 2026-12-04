'use client'

// Fork（almanac ALMNC-65.1）：提案卡的風險標記與差異檢視（改了什麼）。
// 風險只由 lib/workbench/risk.ts 決定（改動內容，不問模型）。
// 展開後一律寫出風險等級與一句理由，下面逐檔列出前後差異（LCS 逐行比較，沒變的行摺起來）。沒有完整前後文的提案（新筆記、任務、時段）沿用原本的 DiffBlock。
// Fork（almanac ALMNC-69.11）：夥伴的提案仍要改到「Scott 指定」的位置（MOC 上 Scott 90 天內親手改過的收錄、區塊、章節）時，
// 收合列標「Scott 指定」，展開後寫出「這是 Scott 指定的位置」與碰到哪些位置（判斷在 lib/moc/scott-pin-check.ts，標記來自 stores/scott-pins）。
// Fork（almanac ALMNC-122.11）：風險改照 lib/workbench/risk.ts 的 decideRisk（只新增＝低風險；改寫或刪除＝需你確認），
// 收合列兩種都標（示意稿標註 6）；能逐段審核的提案改列逐段差異（hunks，由 review-card 傳進來），底下一行說明接受前會存還原點。
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { changeRows, changeStats } from '@/lib/decide/change-diff'
import type { DecideItem } from '@/lib/decide/project'
import type { WorkbenchCard } from '@/lib/workbench/cards'
import { cardRisk, type ContentChange } from '@/lib/workbench/risk'
import { changesPinTouches, type PinTouch } from '@/lib/moc/scott-pin-check'
import type { ScottPin } from '@/lib/moc/scott-pins'
import { cn } from '@/lib/utils'
import useScottPinsStore from '@/stores/scott-pins'
import { DiffBlock } from './decide-parts'

/** 一份改動預設最多列幾行（含摺疊列），其餘按「顯示全部」。 */
const ROW_LIMIT = 60

/** 收合列上的風險小標：「低風險」或「需你確認」；不是提案的卡不顯示。 */
export function RiskBadge({ card }: { card: WorkbenchCard }) {
  const t = useTranslations('workbench.risk')
  const risk = useMemo(() => (card.decide ? cardRisk(card) : null), [card])
  if (!risk) return null
  return (
    <span
      className={cn('rounded-(--r) border px-1.5 text-ui-numeric', risk === 'low' ? 'border-line text-muted-ink' : 'border-warning/50 text-warning')}
      data-testid="card-risk-badge"
      data-risk={risk}
    >
      {t(risk)}
    </span>
  )
}

/** 這張卡的改動碰到哪些有效的 Scott 指定位置（畫面用：連結以檔名比對，不另外查索引）。 */
export function cardPinTouches(changes: readonly ContentChange[] | undefined, pins: readonly ScottPin[], now = Date.now()): PinTouch[] {
  return changes?.length && pins.length ? changesPinTouches(changes, pins, { now }) : []
}

function usePinTouches(changes: readonly ContentChange[] | undefined): PinTouch[] {
  const pins = useScottPinsStore(state => state.pins)
  return useMemo(() => cardPinTouches(changes, pins), [changes, pins])
}

/** 收合列上的「Scott 指定」小標：提案會改到 Scott 指定的位置。 */
export function ScottPinBadge({ card }: { card: WorkbenchCard }) {
  const t = useTranslations('workbench.scottPin')
  // 每週整理卡等批次卡：任何一則碰到就標。
  const changes = useMemo(() => card.decide?.changes ?? card.batch?.flatMap(item => item.changes ?? []), [card])
  const touches = usePinTouches(changes)
  if (!touches.length) return null
  return <span className="rounded-(--r) border border-line px-1.5 text-ui-numeric text-ink" data-testid="card-scott-pin-badge" title={t('notice')}>{t('badge')}</span>
}

/** 展開後：「這是 Scott 指定的位置」＋碰到的位置。 */
export function ScottPinNotice({ changes }: { changes: readonly ContentChange[] | undefined }) {
  const t = useTranslations('workbench.scottPin')
  const touches = usePinTouches(changes)
  if (!touches.length) return null
  const label = (touch: PinTouch) => touch.location === 'block'
    ? t('block', { moc: touch.mocName, block: touch.block ? t(`blocks.${touch.block}`) : touch.label })
    : t(touch.location, { moc: touch.mocName, label: touch.label })
  return (
    <div className="mt-2 rounded-(--r-kbd) border border-line px-3 py-2 text-xs" role="note" data-testid="card-scott-pin">
      <p><b className="font-semibold text-ink">{t('notice')}</b><span className="ml-2 text-muted-ink">{t('hint')}</span></p>
      <ul className="mt-1 list-disc pl-4 text-muted-ink">
        {touches.map((touch, index) => <li key={`${touch.location}:${touch.mocPath}:${touch.label}:${index}`}>{label(touch)}</li>)}
      </ul>
    </div>
  )
}

function changeLabel(t: ReturnType<typeof useTranslations>, change: ContentChange): string {
  if (change.target === 'domain') return t('domainOverview')
  if (change.target === 'memory') return change.path === 'context' ? t('memoryContext') : change.path
  return change.path
}

function ChangeDiff({ change, showPath }: { change: ContentChange, showPath: boolean }) {
  const t = useTranslations('workbench.risk')
  const [all, setAll] = useState(false)
  const rows = useMemo(() => changeRows(change.before, change.after), [change.before, change.after])
  const stats = useMemo(() => changeStats(change.before, change.after), [change.before, change.after])
  const shown = all ? rows : rows.slice(0, ROW_LIMIT)
  return (
    <div className="mt-2" data-testid="change-diff">
      <div className="flex items-baseline gap-2 text-xs">
        {showPath && <span className="min-w-0 truncate text-muted-ink" title={change.path}>{changeLabel(t, change)}</span>}
        {rows.length > 0 && <span className="font-mono text-ui-numeric text-faint tabular-nums">{t('stats', stats)}</span>}
      </div>
      {rows.length === 0
        ? <p className="mt-1 text-xs text-muted-ink">{t('noContent')}</p>
        : (
            <pre className="mt-1 overflow-x-auto rounded-(--r-kbd) border border-line-soft bg-bg px-3 py-2 font-mono text-ui-compact leading-6 whitespace-pre-wrap break-words">
              {shown.map((row, index) => {
                if (row.type === 'gap') return <div key={index} className="text-faint select-none">{t('unchanged', { count: row.count })}</div>
                if (row.type === 'remove') return <div key={index} className="text-muted-ink line-through">{`- ${row.text}`}</div>
                if (row.type === 'add') return <div key={index}><ins className="rounded-(--r-kbd) bg-ink/9 px-0.5 no-underline">{`+ ${row.text}`}</ins></div>
                return <div key={index} className="text-muted-ink">{`  ${row.text}`}</div>
              })}
            </pre>
          )}
      {rows.length > ROW_LIMIT && (
        <button type="button" className="mt-1 cursor-pointer text-xs text-muted-ink underline-offset-2 hover:text-ink hover:underline" onClick={() => setAll(value => !value)}>
          {all ? t('collapse') : t('showAll', { count: rows.length - ROW_LIMIT })}
        </button>
      )}
    </div>
  )
}

/**
 * 展開後的風險說明＋差異檢視。hunks：能逐段審核時的逐段差異（取代整份差異）。
 * restoreNote：工作台接受前會存還原點時顯示說明（批次卡裡的單則不顯示，避免每則重複一行）。
 */
export function ProposalChanges({ card, item, hunks, restoreNote = false }: { card: WorkbenchCard, item: DecideItem, hunks?: ReactNode, restoreNote?: boolean }) {
  const t = useTranslations('workbench.risk')
  const risk = useMemo(() => cardRisk(card), [card])
  const changes = item.changes ?? []
  return (
    <section className="mt-2" data-testid="card-changes" data-risk={risk}>
      <p className="text-xs">
        <b className={cn('font-semibold', risk === 'low' ? 'text-ink' : 'text-warning')}>{t(risk)}</b>
        <span className="ml-2 text-muted-ink">{t(risk === 'low' ? 'lowHint' : 'highHint')}</span>
      </p>
      <ScottPinNotice changes={item.changes} />
      {hunks ?? (changes.length > 0
        ? changes.map((change, index) => <ChangeDiff key={`${change.target}:${change.path}:${index}`} change={change} showPath={changes.length > 1 || change.target !== 'note'} />)
        : item.preview.diff && <DiffBlock diff={item.preview.diff} className="mt-2" />)}
      {restoreNote && <p className="mt-2 text-xs text-muted-ink" data-testid="card-restore-note">{t('restoreNote')}</p>}
    </section>
  )
}
