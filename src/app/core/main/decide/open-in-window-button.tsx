'use client'

// Fork（almanac ALMNC-122.12）：提案詳情的「在新視窗打開」（示意稿標註 11）。只對單一提案出現（批次、研究提案留在工作台）；
// 同一張提案已經開著就聚焦那個視窗。不在桌面 App（瀏覽器預覽）時不顯示。
import { SquareArrowOutUpRight } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { checkIsTauri } from '@/lib/check'
import { canOpenProposalWindow, openProposalWindow } from '@/lib/content-windows'
import type { WorkbenchCard } from '@/lib/workbench/cards'
import { V3_BUTTON_SHAPE } from '@/components/v3/button-shape'
import { cn } from '@/lib/utils'

export function OpenInWindowButton({ card, commanderName }: { card: WorkbenchCard, commanderName: string }) {
  const t = useTranslations('workbench.window')
  if (!checkIsTauri() || !canOpenProposalWindow(card)) return null
  const label = t('open')
  return (
    <button
      type="button"
      data-action="openInWindow"
      aria-label={label}
      title={label}
      onClick={() => {
        void openProposalWindow(card, commanderName)
          .then(result => { if (result === 'unavailable') toast.error(t('openFailed')) })
          .catch(error => {
            console.error('[proposal-window] open failed:', error)
            toast.error(t('openFailed'))
          })
      }}
      className={cn(V3_BUTTON_SHAPE, 'inline-grid aspect-square cursor-pointer place-items-center text-muted-ink outline-none hover:bg-hover hover:text-ink focus-visible:ring-1 focus-visible:ring-ink/60')}
    >
      <SquareArrowOutUpRight aria-hidden className="size-3.5" />
    </button>
  )
}
