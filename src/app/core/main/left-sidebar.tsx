'use client'

import { SidebarV3 } from './sidebar-v3/sidebar-v3'

/**
 * Fork（almanac ALMNC-20）：左側欄換成 v5 側欄（方案 B）。
 * Fork（almanac ALMNC-111.9）：Classic 側欄（啟動列、上下分割、外掛分頁）已移除。
 */
export function LeftSidebar() {
  return <SidebarV3 />
}
