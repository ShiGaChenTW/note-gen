'use client'

// Fork（almanac ALMNC-9）：⌘K 命令面板 + 隨處對話面板的掛載點。由 fork-services.tsx 掛一次。
// Fork（almanac ALMNC-122.6）：⌘K、⌘⇧P、⌘⇧A 的鍵盤處理移到指令清單（app-commands/app-command-service.tsx）。
// Fork（almanac ALMNC-111.1）：V3 下「聚焦側欄搜尋」的請求轉成打開面板的「搜尋內文」（search-bridge.ts）。
import { useEffect } from 'react'
import { useAnywhereStore } from '@/lib/anywhere/store'
import { bridgeSidebarSearchToPalette } from '@/lib/anywhere/search-bridge'
import { AnywhereCommandPalette } from './command-palette'
import { AnywhereChatPanel } from './chat-panel'

export function AnywhereService() {
  useEffect(() => {
    // 上游外掛命令面板的 ⌘⇧P 在這裡掛著時讓給 V3 面板
    useAnywhereStore.setState({ paletteHosted: true })
    return () => useAnywhereStore.setState({ paletteHosted: false })
  }, [])

  useEffect(() => bridgeSidebarSearchToPalette(), [])

  return (
    <>
      <AnywhereCommandPalette />
      <AnywhereChatPanel />
    </>
  )
}
