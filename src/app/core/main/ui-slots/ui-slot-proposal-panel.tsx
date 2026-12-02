'use client'

// Fork（almanac ALMNC-110.2）：夥伴提出的區塊修改預覽（對話下方）。左邊是改後畫面（108 的 LivePagePreview，唯讀 Query），
// 右邊是文字差異；按「套用」才由工具寫入，按「放棄」什麼都不寫。這個元件只回報決定，不碰檔案。
import { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { buildLineDiff } from '@/lib/agent/text-diff'
import { LivePagePreview } from '@/lib/live-pages/preview'
import { createLivePageQueries } from '@/lib/live-pages/vault'
import { findUiSlot } from '@/lib/ui-slots/registry'
import { cn } from '@/lib/utils'
import { getWorkspaceAbsolutePath } from '@/lib/workspace'
import { useUiSlotStore, type UiSlotProposal } from '@/stores/ui-slots'
import { DomainPagePreview } from './domain-page-preview'

export function UiSlotProposalPreview({ proposal, onDecide }: {
  proposal: UiSlotProposal
  onDecide: (decision: 'apply' | 'discard') => void
}) {
  const t = useTranslations('uiSlots')
  const [root, setRoot] = useState<string | null>(null)
  const [decided, setDecided] = useState(false)
  const queries = useMemo(() => root ? createLivePageQueries(root) : undefined, [root])
  const lines = useMemo(() => buildLineDiff(proposal.before, proposal.after), [proposal.before, proposal.after])

  useEffect(() => {
    let active = true
    getWorkspaceAbsolutePath().then(path => { if (active) setRoot(path || null) }, () => undefined)
    return () => { active = false }
  }, [])

  const decide = (decision: 'apply' | 'discard') => {
    if (decided) return
    setDecided(true)
    onDecide(decision)
  }

  const slotName = t(`slots.${proposal.slotId}` as 'slots.domain-overview')
  return (
    <section aria-label={t('proposal.label')} className="my-2 flex flex-col gap-3 rounded-(--r-md) border border-line bg-surface p-3 text-ink">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-ui-compact font-semibold">{t('proposal.slot', { name: slotName })}</h2>
        <p className="text-sm text-muted-ink wrap-break-word">{proposal.summary}</p>
      </div>
      <div className="grid min-w-0 grid-cols-2 gap-3">
        <section aria-label={t('proposal.preview')} className="flex min-w-0 flex-col gap-1.5">
          <h3 className="text-ui-compact font-semibold text-muted-ink">{t('proposal.preview')}</h3>
          <div className="min-w-0 overflow-auto rounded-(--r-md) border border-line bg-bg p-2">
            {/* Fork（almanac ALMNC-110.3）：整頁插槽用自己的元件庫，原生區塊畫成佔位框。 */}
            {findUiSlot(proposal.slotId)?.kind === 'page'
              ? <DomainPagePreview source={proposal.after} tools={queries} />
              : <LivePagePreview source={proposal.after} tools={queries} />}
          </div>
        </section>
        <section aria-label={t('proposal.diff')} className="flex min-w-0 flex-col gap-1.5">
          <h3 className="text-ui-compact font-semibold text-muted-ink">{t('proposal.diff')}</h3>
          <ul aria-label={t('proposal.diff')} className="min-w-0 overflow-auto rounded-(--r-md) border border-line bg-bg p-2 font-mono text-xs leading-5">
            {lines.map((line, index) => (
              <li key={index} className={cn('whitespace-pre-wrap break-all',
                line.type === 'add' && 'bg-success/10',
                line.type === 'remove' && 'bg-destructive/10 line-through',
                line.type === 'equal' && 'text-muted-ink')}>
                <span className="sr-only">{line.type === 'add' ? `${t('proposal.added')}：` : line.type === 'remove' ? `${t('proposal.removed')}：` : ''}</span>
                <span aria-hidden="true">{line.type === 'add' ? '+ ' : line.type === 'remove' ? '− ' : '  '}</span>
                {line.text}
              </li>
            ))}
          </ul>
        </section>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="outline" disabled={decided} onClick={() => decide('discard')}>{t('proposal.discard')}</Button>
        <Button type="button" size="sm" disabled={decided} onClick={() => decide('apply')}>{t('proposal.apply')}</Button>
      </div>
    </section>
  )
}

export default function UiSlotProposalPanel() {
  const proposal = useUiSlotStore(state => state.proposal)
  const decide = useUiSlotStore(state => state.decide)
  if (!proposal) return null
  return <UiSlotProposalPreview key={proposal.id} proposal={proposal} onDecide={decision => decide(proposal.id, decision)} />
}
