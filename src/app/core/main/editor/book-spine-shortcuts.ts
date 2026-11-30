// Fork（almanac ALMNC-101）：V3 滑動書背窗格的快捷鍵比對與相鄰窗格計算。
import type { EditorShortcut } from '@/config/editor-shortcuts'
import { keyboardEventMatchesShortcut, physicalKey } from '@/lib/editor-shortcut-utils'
import { BOOK_SPINE_COMMANDS, type BookSpineCommand } from '@/stores/book-spine'

export function matchBookSpineShortcut(event: KeyboardEvent, shortcuts: readonly EditorShortcut[]): BookSpineCommand | undefined {
  const key = physicalKey(event)
  const normalized = {
    key,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
  } as KeyboardEvent
  return BOOK_SPINE_COMMANDS.find(command => {
    const value = shortcuts.find(shortcut => shortcut.id === command)?.value
    return Boolean(value) && keyboardEventMatchesShortcut(normalized, value!)
  })
}

/**
 * 拉／推只換到相鄰的窗格：拉回（pullNextPane）把右邊下一條書背拉過來成為作用中，
 * 推出（pushActivePane）把作用中的推回右邊、左邊那一個成為作用中。到兩端就停。
 */
export function adjacentBookSpine(paneIds: readonly string[], activeId: string, command: 'pullNextPane' | 'pushActivePane'): string | undefined {
  const index = paneIds.indexOf(activeId)
  if (index < 0) return undefined
  return paneIds[command === 'pullNextPane' ? index + 1 : index - 1]
}
