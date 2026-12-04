'use client'

// Fork（almanac ALMNC-123）：Next 頁面檔只能有預設匯出；畫面在 editor-screen.tsx。
import { useSearchParams } from 'next/navigation'
import { MobileCanvasEditorScreen } from './editor-screen'

export default function MobileCanvasEditorPage() {
  const searchParams = useSearchParams()
  return <MobileCanvasEditorScreen canvasId={searchParams.get('id') || ''} />
}
