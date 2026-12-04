'use client'

// Fork（almanac ALMNC-109）：A2UI 即時頁面對話框的掛載點。命令面板設 store.open；
// 旗標關閉、或不支援的環境都不掛。對話框（含 A2UI 套件）延遲載入，沒打開時不會進主畫面的 bundle。
import { useEffect } from 'react'
import dynamic from 'next/dynamic'
import { useLivePagesA2uiSupported } from '@/lib/live-pages-a2ui/availability'
import { useLivePagesA2uiStore } from '@/lib/live-pages-a2ui/store'
import useSettingStore from '@/stores/setting'

const LivePagesA2uiDialog = dynamic(() => import('./live-pages-a2ui-dialog'), { ssr: false })

export function LivePagesA2uiHost() {
  const supported = useLivePagesA2uiSupported()
  const flag = useSettingStore(state => state.almanacLivePagesA2uiV1)
  const workspacePath = useSettingStore(state => state.workspacePath)
  const open = useLivePagesA2uiStore(state => state.open)
  const setOpen = useLivePagesA2uiStore(state => state.setOpen)
  const enabled = supported && flag === true
  // 關掉旗標或切換筆記庫時收起對話框，避免拿舊筆記庫的頁面繼續操作。
  useEffect(() => { setOpen(false) }, [enabled, workspacePath, setOpen])
  if (!enabled || !open) return null
  return <LivePagesA2uiDialog key={workspacePath} onClose={() => setOpen(false)} />
}
