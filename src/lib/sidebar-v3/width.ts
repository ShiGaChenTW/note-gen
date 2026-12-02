// Fork（almanac ALMNC-62、104.3）：V3 左側欄寬度（像素），兩種樣式各記各的。
// 精簡單欄沿用 ALMNC-62 的紀錄（預設 240、200–400）；圖示列＋面板多一條 48px 圖示列，
// 面板範圍跟精簡單欄一樣（預設 232＝提案第 3 版），所以整欄是 248–448、預設 280。
// 分開記，來回切換時各自回到上次的寬度，不會互相覆寫成不合理的值。
import type { SidebarStyle } from '@/stores/sidebar-style'

export const RAIL_WIDTH_PX = 48

export interface SidebarWidthSpec {
  key: string
  fallback: number
  min: number
  max: number
}

const COMPACT: SidebarWidthSpec = { key: 'almanac:left-sidebar-width', fallback: 240, min: 200, max: 400 }
const RAIL: SidebarWidthSpec = {
  key: 'almanac:left-sidebar-width-rail',
  fallback: RAIL_WIDTH_PX + 232,
  min: RAIL_WIDTH_PX + COMPACT.min,
  max: RAIL_WIDTH_PX + COMPACT.max,
}

export function sidebarWidthSpec(style: SidebarStyle): SidebarWidthSpec {
  return style === 'rail' ? RAIL : COMPACT
}
