import { beforeEach, describe, expect, it } from 'vitest'
import { useAnywhereStore } from './store'

describe('anywhere store', () => {
  beforeEach(() => useAnywhereStore.setState({ paletteOpen: false, chatOpen: false, paletteMode: 'default', paletteSeed: '', paletteSeedRequest: 0 }))

  it('never keeps the palette and the chat panel open together', () => {
    const s = useAnywhereStore.getState()
    s.togglePalette()
    expect(useAnywhereStore.getState()).toMatchObject({ paletteOpen: true, chatOpen: false })
    useAnywhereStore.getState().toggleChat()
    expect(useAnywhereStore.getState()).toMatchObject({ paletteOpen: false, chatOpen: true })
    useAnywhereStore.getState().setPaletteOpen(true)
    expect(useAnywhereStore.getState()).toMatchObject({ paletteOpen: true, chatOpen: false })
  })

  it('toggles closed again', () => {
    useAnywhereStore.getState().toggleChat()
    useAnywhereStore.getState().toggleChat()
    expect(useAnywhereStore.getState().chatOpen).toBe(false)
  })

  // Fork（almanac ALMNC-111.1）：搜尋內文模式
  it('opens full-text search with a seed and bumps the request each time', () => {
    useAnywhereStore.getState().setChatOpen(true)
    useAnywhereStore.getState().openFulltextSearch('番茄鐘')
    expect(useAnywhereStore.getState()).toMatchObject({
      paletteOpen: true, chatOpen: false, paletteMode: 'fulltext', paletteSeed: '番茄鐘', paletteSeedRequest: 1,
    })
    useAnywhereStore.getState().openFulltextSearch()
    expect(useAnywhereStore.getState()).toMatchObject({ paletteSeed: '', paletteSeedRequest: 2 })
  })

  it('returns to the default mode with an empty seed on a plain open', () => {
    useAnywhereStore.getState().openFulltextSearch('x')
    useAnywhereStore.getState().setPaletteOpen(false)
    useAnywhereStore.getState().setPaletteOpen(true)
    expect(useAnywhereStore.getState()).toMatchObject({ paletteMode: 'default', paletteSeed: '' })
    useAnywhereStore.getState().openFulltextSearch('y')
    useAnywhereStore.getState().togglePalette()
    useAnywhereStore.getState().togglePalette()
    expect(useAnywhereStore.getState()).toMatchObject({ paletteOpen: true, paletteMode: 'default', paletteSeed: '' })
  })

  it('switches modes without touching the open state', () => {
    useAnywhereStore.getState().setPaletteOpen(true)
    useAnywhereStore.getState().setPaletteMode('fulltext')
    expect(useAnywhereStore.getState()).toMatchObject({ paletteOpen: true, paletteMode: 'fulltext' })
  })
})
