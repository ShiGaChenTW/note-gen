// Fork（almanac ALMNC-110.3）：依插槽種類選元件庫與檢查——區塊（block）用即時頁面的，整頁（page）用領域頁整頁的。
// 會載入 OpenUI，只給延遲載入的模組用（files.ts、插槽畫面、夥伴工具的動態 import）。
import { validateLivePage } from '@/lib/live-pages/program'
import { validateDomainPage } from './domain-page-program'
import { findUiSlot } from './registry'

export function uiSlotValidator(id: string): (source: string) => string | null {
  return findUiSlot(id)?.kind === 'page' ? validateDomainPage : validateLivePage
}

export function validateUiSlotSource(id: string, source: string): string | null {
  return uiSlotValidator(id)(source)
}
