import { create } from 'zustand'

// Fork（almanac ALMNC-104.2）：V3 桌面版側欄樣式。
// 跟文件切換樣式（ALMNC-97.2）一樣是這台電腦的偏好（螢幕大小不同，適合的樣式不同），存 localStorage、不同步。
/** compact＝精簡單欄（預設，提案第 1 版）、rail＝圖示列＋面板（提案第 3 版）。 */
export const SIDEBAR_STYLES = ['compact', 'rail'] as const
export type SidebarStyle = typeof SIDEBAR_STYLES[number]
export const DEFAULT_SIDEBAR_STYLE: SidebarStyle = 'compact'
/**
 * 已開放給使用者選的樣式。版面還沒做好的樣式不放進來，設定裡顯示但不能選，存到的值也當成預設。
 * ALMNC-104.3 完成圖示列版面後開放 rail。
 */
export const AVAILABLE_SIDEBAR_STYLES: readonly SidebarStyle[] = SIDEBAR_STYLES

export const SIDEBAR_STYLE_KEY = 'almanac:sidebar-style'

export function parseSidebarStyle(value: unknown): SidebarStyle {
  return AVAILABLE_SIDEBAR_STYLES.includes(value as SidebarStyle) ? value as SidebarStyle : DEFAULT_SIDEBAR_STYLE
}

function readStyle(): SidebarStyle {
  try {
    return parseSidebarStyle(globalThis.localStorage?.getItem(SIDEBAR_STYLE_KEY))
  } catch {
    return DEFAULT_SIDEBAR_STYLE
  }
}

interface SidebarStyleState {
  style: SidebarStyle
  setStyle: (style: SidebarStyle) => void
}

export const useSidebarStyleStore = create<SidebarStyleState>(set => ({
  style: readStyle(),
  setStyle: (style) => set({ style: parseSidebarStyle(style) }),
}))

useSidebarStyleStore.subscribe((state, prev) => {
  if (state.style === prev.style) return
  try {
    globalThis.localStorage?.setItem(SIDEBAR_STYLE_KEY, state.style)
  } catch {
    // 私密模式或被擋：只在這次啟動有效
  }
})
