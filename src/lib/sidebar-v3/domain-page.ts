// Fork（almanac ALMNC-54.23）：領域頁目前看的是哪個領域；從別處（例如筆記的領域標籤、研究圖返回）直接開到某個領域也走這裡。
// Fork（almanac ALMNC-119.6）：整理頁的「領域」分頁拿掉了，領域改在主導覽「知識」頁（knowledge/knowledge-page.tsx）。
import { create } from 'zustand'
import { useMainPageOverlay } from './main-page-overlay'

interface DomainPage {
  /** 正在看的領域 id；null＝領域清單。 */
  domainId: string | null
  open: (domainId: string | null) => void
}

export const useDomainPage = create<DomainPage>((set) => ({
  domainId: null,
  open: domainId => set({ domainId }),
}))

/** 開「知識」頁；帶 id 就直接看那個領域。只在 V3 開得起來（show 本身會檢查）。 */
export function showDomainPage(domainId: string | null = null): void {
  useDomainPage.getState().open(domainId)
  useMainPageOverlay.getState().show('knowledge')
}
