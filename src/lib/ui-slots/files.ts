// Fork（almanac ALMNC-110.1）：可自訂區塊的內容檔 `.notegen/slots/<id>.openui`，格式沿用即時頁面（108）。
// 只讀與「回到預設」：回到預設把壞掉的檔案改名成 `<id>.openui.bak`（覆蓋舊備份），之後就顯示預設內容。
// Fork（almanac ALMNC-110.2）：夥伴修改（套用）、復原上一版。每次套用或回到預設前，把目前的版本存進
// `.notegen/slots/history/<id>/<時間>.openui`（原本是預設內容就存一個「預設」標記），復原上一版＝取回最新一份並刪掉它。
// 版本檔跟插槽檔在同一個筆記庫資料夾裡，筆記庫怎麼同步它們就怎麼同步。這裡只寫 `.notegen/slots/` 底下的檔案。
// Fork（almanac ALMNC-110.3）：檢查依插槽種類（programs.ts）；領域頁整頁（domain-page）的檔案、歷史、復原與回到預設跟區塊完全一樣。
import { exists, lstat, mkdir, readDir, readTextFile, remove, rename, writeTextFile } from '@tauri-apps/plugin-fs'
import { buildMessage, parseMessage } from '@/lib/live-pages/openui-local'
import { decodeLivePage, encodeLivePage, MAX_PAGE_LENGTH } from '@/lib/live-pages/program'
import { validateUiSlotSource } from './programs'
import { findUiSlot } from './registry'

export const UI_SLOT_DIRECTORY = '.notegen/slots'
export const UI_SLOT_HISTORY_DIRECTORY = `${UI_SLOT_DIRECTORY}/history`
/** 每個插槽最多留幾份舊版本（超過就刪最舊的）。 */
export const UI_SLOT_HISTORY_LIMIT = 20
const EXTENSION = '.openui'
const MAX_FILE_BYTES = MAX_PAGE_LENGTH * 4 + 256
const HISTORY_NAME = /^\d{8}T\d{9}Z-\d{3}\.openui$/

export class UiSlotFileError extends Error {}

export function uiSlotPath(id: string) {
  if (!findUiSlot(id)) throw new Error(`Unknown UI slot: ${id}`)
  return `${UI_SLOT_DIRECTORY}/${id}${EXTENSION}`
}

export function uiSlotHistoryPath(id: string) {
  if (!findUiSlot(id)) throw new Error(`Unknown UI slot: ${id}`)
  return `${UI_SLOT_HISTORY_DIRECTORY}/${id}`
}

/** 版本檔：自訂內容沿用 108 格式；「原本是預設內容」存成空內容加 default=1。 */
function encodeHistoryEntry(source: string | null) {
  return source === null
    ? buildMessage({ content: '', attributes: { version: '1', default: '1' }, end: true })
    : encodeLivePage(source)
}

function decodeHistoryEntry(id: string, raw: string): string | null {
  const message = parseMessage(raw)
  if (message.attributes.version === '1' && message.attributes.default === '1' && message.end) return null
  const source = decodeLivePage(raw)
  if (validateUiSlotSource(id, source)) throw new Error('Invalid history entry')
  return source
}

function stamp(date: Date) {
  return date.toISOString().replace(/[-:.]/g, '')
}

export interface UiSlotStatus {
  /** 筆記庫裡有這一塊的內容檔（不是預設內容）。 */
  custom: boolean
  /** 可以復原的舊版本數。 */
  history: number
}

export function createUiSlotFiles(root: string, now: () => Date = () => new Date()) {
  const base = root.replace(/[\\/]+$/, '')
  const absolute = (relative: string) => `${base}/${relative}`

  /** 確認路徑上每一層都是真的資料夾（不是符號連結）；create 時沒有就建。沒有又不建回傳 false。 */
  async function realDirectories(relative: string, create = false) {
    let path = ''
    for (const segment of relative.split('/')) {
      path = path ? `${path}/${segment}` : segment
      if (!await exists(absolute(path))) {
        if (!create) return false
        await mkdir(absolute(path))
      }
      const info = await lstat(absolute(path))
      if (!info.isDirectory || info.isSymlink) throw new UiSlotFileError('unsupported-directory')
    }
    return true
  }

  async function regularFile(path: string) {
    const info = await lstat(path)
    if (!info.isFile || info.isSymlink || info.size > MAX_FILE_BYTES) throw new UiSlotFileError('unsupported-file')
  }

  async function read(id: string): Promise<string | null> {
    const path = absolute(uiSlotPath(id))
    if (!await realDirectories(UI_SLOT_DIRECTORY) || !await exists(path)) return null
    await regularFile(path)
    try {
      return decodeLivePage(await readTextFile(path))
    } catch {
      throw new UiSlotFileError('unsupported-file')
    }
  }

  async function historyEntries(id: string) {
    const relative = uiSlotHistoryPath(id)
    if (!await realDirectories(relative)) return []
    return (await readDir(absolute(relative)))
      .filter(entry => entry.isFile && !entry.isSymlink && HISTORY_NAME.test(entry.name))
      .map(entry => entry.name)
      .sort()
  }

  /** 把目前的版本（壞掉的檔案不存）存進歷史，超過上限刪最舊的。 */
  async function pushHistory(id: string, source: string | null) {
    const relative = uiSlotHistoryPath(id)
    await realDirectories(relative, true)
    const latest = (await historyEntries(id)).at(-1)
    let name = `${stamp(now())}-000${EXTENSION}`
    if (latest && name <= latest) {
      // 同一毫秒或時鐘倒退：接在最新一份後面加序號，確保新的永遠排在最後。
      const sequence = Number(latest.slice(-EXTENSION.length - 3, -EXTENSION.length)) + 1
      name = `${latest.slice(0, -EXTENSION.length - 3)}${String(sequence).padStart(3, '0')}${EXTENSION}`
    }
    await writeTextFile(absolute(`${relative}/${name}`), encodeHistoryEntry(source), { createNew: true })
    const entries = await historyEntries(id)
    for (const old of entries.slice(0, Math.max(0, entries.length - UI_SLOT_HISTORY_LIMIT))) {
      await remove(absolute(`${relative}/${old}`))
    }
  }

  /** 讀目前的內容給歷史用：讀不懂或畫不出來（沒過檢查）的檔案回傳 undefined（不存進歷史，改名成 .bak）。 */
  async function currentForHistory(id: string): Promise<string | null | undefined> {
    try {
      const source = await read(id)
      return source !== null && validateUiSlotSource(id, source) ? undefined : source
    } catch (error) {
      if (error instanceof UiSlotFileError && error.message === 'unsupported-file') return undefined
      throw error
    }
  }

  /** 拿掉目前的內容檔（壞掉的改名成 .bak 留著，跟 110.1 一樣）。 */
  async function clearCurrent(id: string, keepBackup: boolean) {
    const path = absolute(uiSlotPath(id))
    if (!await realDirectories(UI_SLOT_DIRECTORY) || !await exists(path)) return
    const info = await lstat(path)
    if (info.isSymlink || !info.isFile) throw new UiSlotFileError('unsupported-file')
    if (keepBackup) await rename(path, `${path}.bak`)
    else await remove(path)
  }

  async function writeCurrent(id: string, source: string) {
    await realDirectories(UI_SLOT_DIRECTORY, true)
    const path = absolute(uiSlotPath(id))
    if (await exists(path)) await regularFile(path)
    await writeTextFile(path, encodeLivePage(source))
  }

  return {
    /** 回傳插槽的 OpenUI 程式；沒有檔案回傳 null（顯示預設）。檔案壞掉丟 UiSlotFileError。 */
    read,
    async status(id: string): Promise<UiSlotStatus> {
      const path = absolute(uiSlotPath(id))
      const custom = await realDirectories(UI_SLOT_DIRECTORY) && await exists(path)
      return { custom, history: (await historyEntries(id)).length }
    },
    /** 套用新內容：先檢查，再把目前的版本存進歷史，最後寫入。 */
    async write(id: string, source: string) {
      const invalid = validateUiSlotSource(id, source)
      if (invalid) throw new UiSlotFileError(`invalid-page: ${invalid}`)
      const current = await currentForHistory(id)
      if (current === undefined) await clearCurrent(id, true)
      await pushHistory(id, current ?? null)
      await writeCurrent(id, source)
    },
    /**
     * 回到預設：目前的自訂內容先存進歷史（可以再復原），再把檔案拿掉。壞掉的檔案（讀不懂、沒過檢查，
     * 或畫面顯示錯誤時按的 broken）改名成 .bak，不進歷史（同 110.1）。
     */
    async reset(id: string, options: { broken?: boolean } = {}) {
      const path = absolute(uiSlotPath(id))
      if (!await realDirectories(UI_SLOT_DIRECTORY) || !await exists(path)) return
      const current = options.broken ? undefined : await currentForHistory(id)
      if (current === undefined) {
        await clearCurrent(id, true)
        return
      }
      if (current !== null) await pushHistory(id, current)
      await clearCurrent(id, false)
    },
    /** 復原上一版：取回最新的一份歷史並刪掉它。沒有歷史回傳 false。 */
    async undo(id: string): Promise<boolean> {
      const entries = await historyEntries(id)
      const latest = entries.at(-1)
      if (!latest) return false
      const path = absolute(`${uiSlotHistoryPath(id)}/${latest}`)
      await regularFile(path)
      let previous: string | null
      try {
        previous = decodeHistoryEntry(id, await readTextFile(path))
      } catch {
        throw new UiSlotFileError('unsupported-history')
      }
      if (previous === null) {
        const current = await currentForHistory(id)
        await clearCurrent(id, current === undefined)
      } else {
        await writeCurrent(id, previous)
      }
      await remove(path)
      return true
    },
  }
}
