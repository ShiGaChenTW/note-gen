// Fork（almanac ALMNC-109）：A2UI 即時頁面只在 V3 桌面版提供（要讀寫筆記庫）。
import { useUiV3 } from '@/lib/fork-ui'
import { checkIsTauri, isMobileDevice } from '@/lib/check'

export function useLivePagesA2uiSupported() {
  const v3 = useUiV3()
  return v3 && checkIsTauri() && !isMobileDevice()
}
