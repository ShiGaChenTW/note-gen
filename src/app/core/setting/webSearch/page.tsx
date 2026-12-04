'use client'

// Fork（almanac ALMNC-123）：Next 的頁面預設匯出不能帶自訂 props（webpack 建置的型別檢查會擋）；
// 內容移到 settings-page.tsx，手機版設定頁直接用具名匯出並傳 mobile。
import { WebSearchSettingPage } from './settings-page'

export default function Page() {
  return <WebSearchSettingPage />
}
