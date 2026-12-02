'use client'

// Fork（almanac ALMNC-110.2）：對話下方放區塊修改預覽的位置。沒有待決的修改時什麼都不畫、也不載入 OpenUI。
import { lazy, Suspense } from 'react'
import { useUiSlotStore } from '@/stores/ui-slots'

const UiSlotProposalPanel = lazy(() => import('./ui-slot-proposal-panel'))

export function UiSlotProposalDock() {
  const pending = useUiSlotStore(state => Boolean(state.proposal))
  if (!pending) return null
  return (
    <Suspense fallback={null}>
      <UiSlotProposalPanel />
    </Suspense>
  )
}
