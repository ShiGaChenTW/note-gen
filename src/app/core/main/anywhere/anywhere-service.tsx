'use client'

// Fork（almanac ALMNC-9）：⌘K 命令面板 + 隨處對話面板的掛載點。由 fork-services.tsx 掛一次。
// 只在新介面（v3）啟用；classic 時 ⌘K 仍由側欄搜尋接手（use-focus-search-shortcut.ts），也沒有隨處對話。
// Fork（almanac ALMNC-122.6）：⌘K、⌘⇧P、⌘⇧A 的鍵盤處理移到指令清單（app-commands/app-command-service.tsx）。
// Fork（almanac ALMNC-111.1）：V3 下「聚焦側欄搜尋」的請求轉成打開面板的「搜尋內文」（search-bridge.ts）。
import { useEffect } from 'react'
import { useUiV3 } from '@/lib/fork-ui'
import { useAnywhereStore } from '@/lib/anywhere/store'
import { bridgeSidebarSearchToPalette } from '@/lib/anywhere/search-bridge'
import { AnywhereCommandPalette } from './command-palette'
import { AnywhereChatPanel } from './chat-panel'

export function AnywhereService() {
  const isUiV3 = useUiV3()

  useEffect(() => {
    if (!isUiV3) {
      useAnywhereStore.setState({ paletteOpen: false, chatOpen: false, paletteHosted: false })
      return
    }
    // 上游外掛命令面板的 ⌘⇧P 在這裡掛著時讓給 V3 面板
    useAnywhereStore.setState({ paletteHosted: true })
    return () => useAnywhereStore.setState({ paletteHosted: false })
  }, [isUiV3])

  useEffect(() => (isUiV3 ? bridgeSidebarSearchToPalette() : undefined), [isUiV3])

  if (!isUiV3) return null
  return (
    <>
      <AnywhereCommandPalette />
      <AnywhereChatPanel />
    </>
  )
}
