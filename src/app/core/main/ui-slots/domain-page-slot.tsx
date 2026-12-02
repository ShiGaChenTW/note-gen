'use client'

// Fork（almanac ALMNC-110.3）：領域頁整頁的掛載點。要同時打開「可自訂區塊」（almanacUiSlotsV1）與子旗標
// almanacUiSlotsDomainPageV1，且是 V3 桌面版，DomainDetail 才改走整頁模式；否則畫原生畫面，也不載入 OpenUI。
// 整頁模式延遲載入 domain-page-view（讀 .notegen/slots/domain-page.openui，OpenUI 決定排列，區塊本身是原生 React 元件）。
import { lazy, Suspense, type ReactNode } from 'react'
import { useLivePagesSupported } from '@/lib/live-pages/availability'
import type { DomainBlockKey, DomainBlockPlacement } from '@/lib/ui-slots/domain-page-library'
import useSettingStore from '@/stores/setting'

const DomainPageView = lazy(() => import('./domain-page-view'))

export function useDomainPageMode() {
  const supported = useLivePagesSupported()
  const slots = useSettingStore(state => state.almanacUiSlotsV1)
  const page = useSettingStore(state => state.almanacUiSlotsDomainPageV1)
  return supported && slots === true && page === true
}

export interface DomainPageSlotProps {
  /** 固定的頁首；links＝放在頁首的相關領域，extra＝版面按鈕或錯誤訊息。 */
  header: (links: ReactNode, extra?: ReactNode) => ReactNode
  /** 一個原生區塊（沒有內容的區塊回傳 null，跟原生畫面一樣）。 */
  block: (key: DomainBlockKey, placement: DomainBlockPlacement) => ReactNode
  /** 原生畫面（載入中、頁面檔壞掉時退回這個）；extra 放進頁首。 */
  native: (extra?: ReactNode) => ReactNode
}

export function DomainPageSlot(props: DomainPageSlotProps) {
  return (
    <Suspense fallback={props.native()}>
      <DomainPageView {...props} />
    </Suspense>
  )
}
