// Fork（almanac ALMNC-110.1）：可自訂區塊的內容檔 `.notegen/slots/<id>.openui`，格式沿用即時頁面（108）。
// 只讀與「回到預設」：回到預設把壞掉的檔案改名成 `<id>.openui.bak`（覆蓋舊備份），之後就顯示預設內容。
import { exists, lstat, readTextFile, rename } from '@tauri-apps/plugin-fs'
import { decodeLivePage, MAX_PAGE_LENGTH } from '@/lib/live-pages/program'
import { findUiSlot } from './registry'

export const UI_SLOT_DIRECTORY = '.notegen/slots'
const EXTENSION = '.openui'
const MAX_FILE_BYTES = MAX_PAGE_LENGTH * 4 + 256

export class UiSlotFileError extends Error {}

export function uiSlotPath(id: string) {
  if (!findUiSlot(id)) throw new Error(`Unknown UI slot: ${id}`)
  return `${UI_SLOT_DIRECTORY}/${id}${EXTENSION}`
}

export function createUiSlotFiles(root: string) {
  const base = root.replace(/[\\/]+$/, '')
  const absolute = (relative: string) => `${base}/${relative}`

  async function realDirectories() {
    let path = ''
    for (const segment of UI_SLOT_DIRECTORY.split('/')) {
      path = path ? `${path}/${segment}` : segment
      if (!await exists(absolute(path))) return false
      const info = await lstat(absolute(path))
      if (!info.isDirectory || info.isSymlink) throw new UiSlotFileError('unsupported-directory')
    }
    return true
  }

  return {
    /** 回傳插槽的 OpenUI 程式；沒有檔案回傳 null（顯示預設）。檔案壞掉丟 UiSlotFileError。 */
    async read(id: string): Promise<string | null> {
      const path = absolute(uiSlotPath(id))
      if (!await realDirectories() || !await exists(path)) return null
      const info = await lstat(path)
      if (!info.isFile || info.isSymlink || info.size > MAX_FILE_BYTES) throw new UiSlotFileError('unsupported-file')
      try {
        return decodeLivePage(await readTextFile(path))
      } catch {
        throw new UiSlotFileError('unsupported-file')
      }
    },
    /** 回到預設：把現有檔案改名成備份，下次讀不到檔案就顯示預設內容。 */
    async reset(id: string) {
      const path = absolute(uiSlotPath(id))
      if (!await realDirectories() || !await exists(path)) return
      const info = await lstat(path)
      if (info.isSymlink || !info.isFile) throw new UiSlotFileError('unsupported-file')
      await rename(path, `${path}.bak`)
    },
  }
}
