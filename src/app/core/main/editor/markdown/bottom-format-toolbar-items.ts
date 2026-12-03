// Fork（almanac ALMNC-54.17）：V3 編輯器底部浮動格式列的項目定義與「哪些項目亮起」的對應。
// 純資料與純函式，不碰 React，方便測試。畫面在 bottom-format-toolbar.tsx。
import type { EditorShortcutCommandId } from '@/config/editor-shortcuts'

export type BottomToolbarItemId =
  | 'bold' | 'italic' | 'underline' | 'strike' | 'code'
  | 'heading1' | 'heading2' | 'heading3'
  | 'highlight' | 'textColor' | 'bulletList'
  | 'table' | 'image' | 'link'
  | 'attachment'
  | 'orderedList' | 'taskList' | 'blockquote' | 'codeBlock' | 'horizontalRule' | 'clearFormatting'

export interface BottomToolbarItem {
  id: BottomToolbarItemId
  /** 有對應的編輯器快捷鍵時，名稱用設定頁同一份翻譯、提示裡附上目前的快捷鍵 */
  shortcut?: EditorShortcutCommandId
  /** 給 editor.isActive 的參數；沒有就是不會亮的動作（插入類） */
  active?: { name: string, attrs?: Record<string, unknown> }
}

/** 底部列：依參考圖分五組，組與組之間有細分隔線；最後是「⋯ 更多」。 */
export const BOTTOM_TOOLBAR_GROUPS: BottomToolbarItem[][] = [
  [
    { id: 'bold', shortcut: 'toggleBold', active: { name: 'bold' } },
    { id: 'italic', shortcut: 'toggleItalic', active: { name: 'italic' } },
    { id: 'underline', shortcut: 'toggleUnderline', active: { name: 'underline' } },
    { id: 'strike', shortcut: 'toggleStrike', active: { name: 'strike' } },
    { id: 'code', shortcut: 'toggleInlineCode', active: { name: 'code' } },
  ],
  [
    { id: 'heading1', shortcut: 'toggleHeading1', active: { name: 'heading', attrs: { level: 1 } } },
    { id: 'heading2', shortcut: 'toggleHeading2', active: { name: 'heading', attrs: { level: 2 } } },
    { id: 'heading3', shortcut: 'toggleHeading3', active: { name: 'heading', attrs: { level: 3 } } },
  ],
  [
    { id: 'highlight', shortcut: 'toggleHighlight', active: { name: 'highlight' } },
    { id: 'textColor', active: { name: 'textColor' } },
    { id: 'bulletList', shortcut: 'toggleBulletList', active: { name: 'bulletList' } },
  ],
  [
    { id: 'table', shortcut: 'insertTable' },
    { id: 'image', shortcut: 'insertImage' },
    { id: 'link', shortcut: 'openLinkInput', active: { name: 'link' } },
  ],
  [
    { id: 'attachment' },
  ],
]

/** 「⋯ 更多」選單裡的項目。 */
export const BOTTOM_TOOLBAR_MORE: BottomToolbarItem[] = [
  { id: 'orderedList', shortcut: 'toggleOrderedList', active: { name: 'orderedList' } },
  { id: 'taskList', shortcut: 'toggleTaskList', active: { name: 'taskList' } },
  { id: 'blockquote', shortcut: 'toggleBlockquote', active: { name: 'blockquote' } },
  { id: 'codeBlock', shortcut: 'toggleCodeBlock', active: { name: 'codeBlock' } },
  { id: 'horizontalRule', shortcut: 'insertHorizontalRule' },
  { id: 'clearFormatting' },
]

/**
 * Fork（almanac ALMNC-120 S6）：放不下的組收進「⋯ 更多」。
 * 寬度用固定尺寸算（不量 DOM）：按鈕 28、按鈕間距 2、分隔線 1＋左右 4、列內距 4×2。
 * 列的子元素依序是：各組（第二組起前面有分隔線）、分隔線、「⋯」。
 */
export const BOTTOM_TOOLBAR_METRICS = { button: 28, gap: 2, divider: 9, padding: 8 } as const

function groupWidth(group: BottomToolbarItem[], index: number): number {
  const { button, gap, divider } = BOTTOM_TOOLBAR_METRICS
  const items = group.length * button + (group.length - 1) * gap
  return index > 0 ? divider + gap + items : items
}

/** 顯示前 count 組時整列的寬度（含尾端分隔線與「⋯」）。 */
export function bottomToolbarWidth(count: number, groups: BottomToolbarItem[][] = BOTTOM_TOOLBAR_GROUPS): number {
  const { button, gap, divider, padding } = BOTTOM_TOOLBAR_METRICS
  const shown = groups.slice(0, count).reduce((sum, group, index) => sum + groupWidth(group, index), 0)
  // 子元素：count 組＋分隔線＋「⋯」，間距 count+1 個
  return padding + shown + divider + button + (count + 1) * gap
}

/**
 * 可用寬度下能完整顯示的組數；從最後一組開始收。至少留第一組。
 * 寬度未知（0 或負數，例如還沒量到）時全部顯示。
 */
export function visibleToolbarGroupCount(available: number, groups: BottomToolbarItem[][] = BOTTOM_TOOLBAR_GROUPS): number {
  if (!(available > 0)) return groups.length
  for (let count = groups.length; count > 1; count -= 1) {
    if (bottomToolbarWidth(count, groups) <= available) return count
  }
  return 1
}

/**
 * 收進「⋯」的項目：被收起的組（依原順序）排在原本的更多項目前面。
 * 顏色鈕是彈出式選單，放不進下拉選單，收起時略過（選取文字時泡泡選單仍有顏色）。
 */
export function overflowToolbarItems(visibleCount: number, groups: BottomToolbarItem[][] = BOTTOM_TOOLBAR_GROUPS): BottomToolbarItem[] {
  return groups.slice(visibleCount).flat().filter(item => item.id !== 'highlight' && item.id !== 'textColor')
}

/**
 * Fork（almanac ALMNC-120 S6）：打字時格式列退淡。
 * - 觸發：編輯器收到使用者輸入（beforeinput：打字、刪除、換行、輸入法），按工具列按鈕下的指令不算。
 * - 恢復：滑鼠移動，或停止輸入 TYPING_FADE_IDLE_MS 後。列被滑過或鍵盤聚焦時不退淡（CSS）。
 */
export const TYPING_FADE_IDLE_MS = 1000

export type IsActive = (name: string, attrs?: Record<string, unknown>) => boolean

/** 目前游標／選取範圍下亮起的項目（含「更多」裡的）。 */
export function activeToolbarItems(isActive: IsActive): Set<BottomToolbarItemId> {
  const active = new Set<BottomToolbarItemId>()
  for (const item of [...BOTTOM_TOOLBAR_GROUPS.flat(), ...BOTTOM_TOOLBAR_MORE]) {
    if (item.active && isActive(item.active.name, item.active.attrs)) active.add(item.id)
  }
  return active
}

/**
 * Fork（almanac ALMNC-56.2 P04）：格式列重繪只看這份狀態——亮起的項目（含「更多」裡的），以及顏色鈕底下色條要顯示的顏色。
 * 打字時這份狀態通常不變，useEditorState 用 sameBottomToolbarState 比對，不變就不重繪整列。
 */
export interface BottomToolbarState {
  /** 亮起的項目 id，依定義順序 */
  active: BottomToolbarItemId[]
  highlightColor: string
  textColor: string
}

export function bottomToolbarState(isActive: IsActive, colorOf: (mark: 'highlight' | 'textColor') => unknown): BottomToolbarState {
  const color = (mark: 'highlight' | 'textColor') => {
    const value = colorOf(mark)
    return typeof value === 'string' ? value : ''
  }
  return { active: [...activeToolbarItems(isActive)], highlightColor: color('highlight'), textColor: color('textColor') }
}

export function sameBottomToolbarState(a: BottomToolbarState | null, b: BottomToolbarState | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return a.highlightColor === b.highlightColor
    && a.textColor === b.textColor
    && a.active.length === b.active.length
    && a.active.every((id, index) => id === b.active[index])
}

/** 快捷鍵顯示成 macOS 的符號（⌘⇧⌥⌃），其他平台用 Ctrl+／Shift+／Alt+。空字串代表沒有快捷鍵。 */
export function formatShortcutLabel(shortcut: string, mac: boolean): string {
  if (!shortcut) return ''
  const parts = shortcut.split('+').filter(Boolean)
  const key = parts.pop() ?? ''
  const keyLabel = key.length === 1 ? key.toUpperCase() : key
  if (mac) {
    const symbols: Record<string, string> = { Shift: '⇧', Mod: '⌘', Meta: '⌘', Ctrl: '⌃', Alt: '⌥' }
    const order = ['Ctrl', 'Alt', 'Shift', 'Mod', 'Meta']
    const mods = order.filter(mod => parts.includes(mod)).map(mod => symbols[mod])
    return `${mods.join('')}${keyLabel}`
  }
  const names: Record<string, string> = { Shift: 'Shift', Mod: 'Ctrl', Meta: 'Win', Ctrl: 'Ctrl', Alt: 'Alt' }
  const order = ['Mod', 'Ctrl', 'Alt', 'Shift', 'Meta']
  const mods = [...new Set(order.filter(mod => parts.includes(mod)).map(mod => names[mod]))]
  return [...mods, keyLabel].join('+')
}
