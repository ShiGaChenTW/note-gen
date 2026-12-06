// Fork（almanac ALMNC-111.9）：分頁資料型別從上游的 tab-bar.tsx 搬出來。Classic 移除後 TabBar 元件沒人用，
// 文件切換器、筆記工具列等仍要用這個型別；tab-bar.tsx 改成從這裡 re-export。
import type { Mark } from '@/db/marks'

export interface TabInfo {
  id: string
  path: string
  name: string
  isFolder: boolean
  kind?: 'file' | 'record' | 'canvas' | 'blank' | 'plugin' | 'browser'
  autoCreated?: boolean
  preview?: boolean
  pinned?: boolean
  markId?: number
  markType?: Mark['type']
  canvasId?: string
  url?: string
}
