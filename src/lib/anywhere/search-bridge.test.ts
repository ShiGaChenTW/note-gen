// Fork（almanac ALMNC-111.1）：V3 把「聚焦側欄搜尋」請求轉成打開指令面板的搜尋內文。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useSidebarStore } from '@/stores/sidebar'
import { bridgeSidebarSearchToPalette } from './search-bridge'
import { useAnywhereStore } from './store'

describe('bridgeSidebarSearchToPalette', () => {
  let stop: () => void = () => undefined
  beforeEach(() => {
    useAnywhereStore.setState({ paletteOpen: false, chatOpen: false, paletteMode: 'default', paletteSeed: '', paletteSeedRequest: 0 })
    useSidebarStore.setState({ sidebarSearchFocusRequest: 3 })
  })
  afterEach(() => stop())

  it('opens the palette in full-text mode on each new focus request', () => {
    stop = bridgeSidebarSearchToPalette()
    expect(useAnywhereStore.getState().paletteOpen).toBe(false)
    useSidebarStore.setState({ sidebarSearchFocusRequest: 4 })
    expect(useAnywhereStore.getState()).toMatchObject({ paletteOpen: true, paletteMode: 'fulltext', paletteSeed: '', paletteSeedRequest: 1 })
    useSidebarStore.setState({ sidebarSearchFocusRequest: 5 })
    expect(useAnywhereStore.getState().paletteSeedRequest).toBe(2)
  })

  it('ignores unrelated sidebar changes and stops after unsubscribing', () => {
    stop = bridgeSidebarSearchToPalette()
    useSidebarStore.setState({ leftSidebarVisible: !useSidebarStore.getState().leftSidebarVisible })
    expect(useAnywhereStore.getState().paletteOpen).toBe(false)
    stop()
    useSidebarStore.setState({ sidebarSearchFocusRequest: 9 })
    expect(useAnywhereStore.getState().paletteOpen).toBe(false)
  })
})
