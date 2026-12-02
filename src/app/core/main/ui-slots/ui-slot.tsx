'use client'

// Fork（almanac ALMNC-110.1）：可自訂區塊的掛載點。實驗旗標 almanacUiSlotsV1 關閉（或不是 V3 桌面）時什麼都不畫，
// 也不載入 OpenUI，原生畫面完全不變；打開後才延遲載入 ui-slot-view（讀 .notegen/slots/<id>.openui 並用 108 的 Renderer 畫）。
import { lazy, Suspense } from 'react'
import { useLivePagesSupported } from '@/lib/live-pages/availability'
import type { UiSlotId } from '@/lib/ui-slots/registry'
import useSettingStore from '@/stores/setting'

const UiSlotView = lazy(() => import('./ui-slot-view'))

export interface UiSlotProps {
  id: UiSlotId
  className?: string
  /** 區塊標題的樣式，配合所在畫面（總覽用 px-1、領域頁加底線）。 */
  underline?: boolean
  labelClassName?: string
}

export function UiSlot(props: UiSlotProps) {
  const supported = useLivePagesSupported()
  const enabled = useSettingStore(state => state.almanacUiSlotsV1)
  if (!supported || enabled !== true) return null
  return (
    <Suspense fallback={null}>
      <UiSlotView {...props} />
    </Suspense>
  )
}
