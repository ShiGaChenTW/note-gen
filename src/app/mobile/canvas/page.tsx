'use client'

// Fork（almanac ALMNC-123）：Next 頁面檔只能有預設匯出；內容在 canvas-page.tsx（畫布編輯頁也重用 MobileCanvasPage）。
import { MobileCanvasPage } from './canvas-page'

export default function Page() {
  return <MobileCanvasPage />
}
