'use client'

// Fork（almanac ALMNC-122.11）：提案詳情的逐段差異（示意稿標註 6）：每一段一個框，框頭寫檔名與「第 N 段」，右邊「接受這段／略過」；
// 預設全部接受，略過的段淡掉。選了哪幾段放在 stores/hunk-review，底部主要按鈕（review-card.tsx）跟著顯示「接受 N 段」或「略過整張」。
// 每一段可以拿到焦點（點它或 Tab 進去）＝段落焦點模式，單鍵見 lib/workbench/hunk-keys.ts。
import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { useAgentTaskStore } from '@/lib/agent-tasks'
import { hunkOutcome, hunkRows, hunkTargetOf, proposalHunks, type HunkTarget } from '@/lib/decide/hunks'
import type { WorkbenchCard } from '@/lib/workbench/cards'
import { cn } from '@/lib/utils'
import useCollectStore from '@/stores/collect'
import useHunkReviewStore, { useSkippedHunks } from '@/stores/hunk-review'

/** 這張卡能不能逐段審核（只改一份筆記、寫入方式能換成只含選中段的內容）；不能就是 null（照原本整張接受）。 */
export function useHunkTarget(card: Pick<WorkbenchCard, 'decide'>): HunkTarget | null {
  const item = card.decide
  const ref = item?.ref
  const proposal = useCollectStore(state => ref?.source === 'collect'
    ? state.items.find(entry => entry.id === ref.itemId)?.proposals.find(entry => entry.id === ref.proposalId)
    : undefined)
  const draft = useAgentTaskStore(state => ref?.source === 'draft'
    ? state.tasks.find(task => task.id === ref.taskId)?.drafts.find(entry => entry.id === ref.draftId)
    : undefined)
  return useMemo(() => hunkTargetOf(item, { proposal, draft }), [item, proposal, draft])
}

/** 底部主要按鈕的字：全部略過＝「略過整張」，其餘＝「接受 N 段」（N＝實際會套用的段數）。 */
export function useHunkAcceptLabel(cardKey: string, target: HunkTarget | null): string | null {
  const t = useTranslations('workbench.actions')
  const skipped = useSkippedHunks(cardKey)
  if (!target) return null
  const outcome = hunkOutcome(target.total, skipped)
  if (outcome.kind === 'none') return t('skipAll')
  return t('acceptHunks', { count: outcome.kind === 'all' ? target.total : outcome.accepted.length })
}

const MINI = 'cursor-pointer rounded-(--r-kbd) px-2 py-0.5 text-xs outline-none transition-colors duration-100 hover:bg-hover hover:text-ink focus-visible:ring-1 focus-visible:ring-ink/60'

export function HunkList({ cardKey, target }: { cardKey: string, target: HunkTarget }) {
  const t = useTranslations('workbench.risk')
  const skipped = useSkippedHunks(cardKey)
  const setAccepted = useHunkReviewStore(state => state.setAccepted)
  const parsed = useMemo(() => proposalHunks(target.change.before, target.change.after), [target])
  const name = (target.change.path.split('/').pop() ?? target.change.path).replace(/\.md$/i, '')
  return (
    <div className="mt-2 space-y-2" data-testid="card-hunks" aria-label={t('hunks')} role="group">
      {parsed.hunks.map(hunk => {
        const accepted = !skipped.includes(hunk.index)
        const label = t('hunkLabel', { index: hunk.index + 1 })
        return (
          <div
            key={hunk.index}
            role="group"
            aria-label={`${name} ${label}`}
            tabIndex={0}
            data-hunk={hunk.index}
            data-accepted={accepted}
            data-testid="card-hunk"
            className="overflow-hidden rounded-(--r-kbd) border border-line-soft outline-none focus-visible:ring-1 focus-visible:ring-ink/60"
          >
            <div className="flex items-center gap-2 border-b border-line-soft py-1 pr-1 pl-3 text-xs text-muted-ink">
              <b className="min-w-0 truncate font-medium text-ink" title={target.change.path}>{name}</b>
              <span className="shrink-0">{label}</span>
              <span className="flex-1" />
              <button type="button" data-hunk-action="accept" aria-pressed={accepted} className={cn(MINI, accepted ? 'bg-active text-ink' : 'text-muted-ink')} onClick={() => setAccepted(cardKey, hunk.index, true)}>
                {t('acceptHunk')}
              </button>
              <button type="button" data-hunk-action="skip" aria-pressed={!accepted} className={cn(MINI, !accepted ? 'bg-active text-ink' : 'text-muted-ink')} onClick={() => setAccepted(cardKey, hunk.index, false)}>
                {t('skipHunk')}
              </button>
            </div>
            <pre className={cn('overflow-x-auto bg-bg px-3 py-1.5 font-mono text-ui-compact leading-6 whitespace-pre-wrap break-words', !accepted && 'opacity-50')}>
              {hunkRows(parsed, hunk).map((row, index) => {
                if (row.type === 'remove') return <div key={index} className="text-muted-ink line-through">{`- ${row.text}`}</div>
                if (row.type === 'add') return <div key={index}><ins className="rounded-(--r-kbd) bg-ink/9 px-0.5 no-underline">{`+ ${row.text}`}</ins></div>
                return <div key={index} className="text-muted-ink">{`  ${row.text}`}</div>
              })}
            </pre>
          </div>
        )
      })}
    </div>
  )
}
