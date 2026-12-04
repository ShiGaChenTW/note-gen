import { describe, expect, it } from 'vitest'
import { defaultEditorShortcuts } from '@/config/editor-shortcuts'
import { adjacentBookSpine, matchBookSpineShortcut } from './book-spine-shortcuts'

describe('book-spine shortcuts', () => {
  it('辨識五個預設鍵（⌃⌘，ALMNC-122.6）與改綁後的新鍵', () => {
    // unit 專案跑在 node，沒有 KeyboardEvent；比對只看這幾個欄位
    const key = (value: string, code: string, modifiers: Partial<KeyboardEvent> = {}) =>
      ({ key: value, code, altKey: false, shiftKey: false, metaKey: false, ctrlKey: false, ...modifiers }) as KeyboardEvent
    const mac = /Mac/i.test(globalThis.navigator?.platform ?? '')
    const ctrlMod = mac ? { metaKey: true, ctrlKey: true } : { ctrlKey: true }
    expect(matchBookSpineShortcut(key('[', 'BracketLeft', ctrlMod), defaultEditorShortcuts)).toBe('pullNextPane')
    expect(matchBookSpineShortcut(key(']', 'BracketRight', ctrlMod), defaultEditorShortcuts)).toBe('pushActivePane')
    expect(matchBookSpineShortcut(key('t', 'KeyT', ctrlMod), defaultEditorShortcuts)).toBe('newBookSpinePane')
    expect(matchBookSpineShortcut(key('w', 'KeyW', ctrlMod), defaultEditorShortcuts)).toBe('closeBookSpinePane')
    expect(matchBookSpineShortcut(key('s', 'KeyS', ctrlMod), defaultEditorShortcuts)).toBe('toggleBookSpinePanes')
    // 舊預設 ⇧⌥T 不再是書背
    expect(matchBookSpineShortcut(key('ˇ', 'KeyT', { altKey: true, shiftKey: true }), defaultEditorShortcuts)).toBeUndefined()
    const rebound = defaultEditorShortcuts.map(shortcut => shortcut.id === 'newBookSpinePane' ? { ...shortcut, value: 'Alt+P' } : shortcut)
    expect(matchBookSpineShortcut(key('π', 'KeyP', { altKey: true }), rebound)).toBe('newBookSpinePane')
    expect(matchBookSpineShortcut(key('t', 'KeyT', ctrlMod), rebound)).toBeUndefined()
  })

  it('拉推只切換相鄰窗格，到兩端停止', () => {
    const panes = ['a', 'b', 'c']
    expect(adjacentBookSpine(panes, 'b', 'pullNextPane')).toBe('c')
    expect(adjacentBookSpine(panes, 'b', 'pushActivePane')).toBe('a')
    expect(adjacentBookSpine(panes, 'c', 'pullNextPane')).toBeUndefined()
    expect(adjacentBookSpine(panes, 'a', 'pushActivePane')).toBeUndefined()
  })
})

describe('bookSpineClaimsKey', () => {
  it('並排書背窗格時才認得拉／推鍵（ALMNC-122.6 起改 ⌃⌘，不再和日記切換共用）', async () => {
    const { bookSpineClaimsKey, registerBookSpinesActive } = await import('./book-spine-shortcuts')
    const mod = /Mac/i.test(globalThis.navigator?.platform ?? '') ? { metaKey: true, ctrlKey: true } : { ctrlKey: true }
    const event = { key: '[', code: 'BracketLeft', altKey: false, shiftKey: false, metaKey: false, ...mod } as KeyboardEvent
    expect(bookSpineClaimsKey(event)).toBe(false)
    registerBookSpinesActive(() => true)
    expect(bookSpineClaimsKey(event)).toBe(true)
    expect(bookSpineClaimsKey({ ...event, code: 'KeyQ', key: 'q' } as KeyboardEvent)).toBe(false)
    registerBookSpinesActive(null)
    expect(bookSpineClaimsKey(event)).toBe(false)
  })
})
