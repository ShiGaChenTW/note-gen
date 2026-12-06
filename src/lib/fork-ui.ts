// Fork（almanac ALMNC-7）：新舊介面開關。
// Fork（almanac ALMNC-111.9）：Classic 介面已移除，一律使用 V3。開關、設定列與跨視窗同步都拿掉了；
// 這裡只剩三件事：<html data-ui="v3">（Tailwind 的 v3: variant 與 CSS 靠它生效）、
// 舊使用者存的 almanacUiMode === 'classic' 遷移成 'v3' 並提示一次、
// 給既有呼叫端的相容函式 useUiV3()／isUiV3()（永遠 true，ALMNC-111.9 後續段移除呼叫端後一起刪）。
import { create } from 'zustand'
import { isMainWindow } from '@/lib/window-role'

/**
 * @deprecated Fork（almanac ALMNC-111.9）：Classic 已移除，執行期只會是 'v3'。
 * 'classic' 只為了讓還沒清掉的 classic 測試案例能編譯，ALMNC-111.9 後續段刪除。
 */
export type UiMode = 'v3' | 'classic'

/** store.json 與 localStorage 裡舊開關的 key；只剩遷移會讀寫它 */
export const UI_MODE_KEY = 'almanacUiMode'
export const DEFAULT_UI_MODE = 'v3' as const

const RETIRED_CLASSIC = 'classic'

/** 套到 <html data-ui>；一律 v3 */
export function applyUiMode(): void {
  if (typeof document !== 'undefined') document.documentElement.dataset.ui = DEFAULT_UI_MODE
}

/** 首屏前執行的腳本（放在 layout 的 beforeInteractive Script）：直接設 v3 */
export const UI_MODE_BOOT_SCRIPT = `document.documentElement.dataset.ui='${DEFAULT_UI_MODE}'`

export interface UiModeStorage {
  get: (key: string) => Promise<unknown>
  set: (key: string, value: unknown) => Promise<void>
  save: () => Promise<void>
}

/** localStorage 的最小介面（測試可傳假的；沒有或不可用時傳 null） */
export interface UiModeLocalStorage {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

function readLocal(local: UiModeLocalStorage | null | undefined): string | null {
  try {
    return local?.getItem(UI_MODE_KEY) ?? null
  } catch {
    return null
  }
}

/** 舊使用者是否存過 classic（store.json 或 localStorage 任一處）。只讀不寫。 */
export async function hasRetiredClassicMode(storage: UiModeStorage, local?: UiModeLocalStorage | null): Promise<boolean> {
  return (await storage.get(UI_MODE_KEY)) === RETIRED_CLASSIC || readLocal(local) === RETIRED_CLASSIC
}

/**
 * 把存成 classic 的值改寫成 'v3'（store.json 與 localStorage 各自只改是 classic 的那處）。
 * 回傳是否真的改寫了；改寫過之後再呼叫就回 false，所以提示只會有一次。
 */
export async function migrateRetiredClassicMode(storage: UiModeStorage, local?: UiModeLocalStorage | null): Promise<boolean> {
  let migrated = false
  if ((await storage.get(UI_MODE_KEY)) === RETIRED_CLASSIC) {
    await storage.set(UI_MODE_KEY, DEFAULT_UI_MODE)
    await storage.save()
    migrated = true
  }
  if (readLocal(local) === RETIRED_CLASSIC) {
    try {
      local?.setItem(UI_MODE_KEY, DEFAULT_UI_MODE)
    } catch {
      // localStorage 不可用時只剩 store.json 那份，下次啟動也不會再判成 classic
    }
    migrated = true
  }
  return migrated
}

async function defaultStorage(): Promise<UiModeStorage> {
  const { Store } = await import('@tauri-apps/plugin-store')
  return Store.load('store.json')
}

function defaultLocal(): UiModeLocalStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

interface UiModeState {
  /** @deprecated Fork（almanac ALMNC-111.9）：執行期一律 'v3'，ALMNC-111.9 後續段移除讀它的呼叫端後刪除 */
  mode: UiMode
  /** 啟動檢查（含 classic 遷移判斷）跑完；等它的背景服務照舊靠這個起跑 */
  loaded: boolean
  /** 舊使用者存過 classic、還沒看過「Classic 已移除」提示 */
  retiredClassicNotice: boolean
  /** 啟動時呼叫一次：套 v3，主視窗檢查是否要提示 Classic 已移除 */
  load: (storage?: UiModeStorage, local?: UiModeLocalStorage | null) => Promise<void>
  /** 提示顯示後呼叫：把存的 classic 改寫成 'v3'，之後不再提示 */
  acknowledgeRetiredClassic: (storage?: UiModeStorage, local?: UiModeLocalStorage | null) => Promise<void>
}

export const useUiModeStore = create<UiModeState>((set) => ({
  mode: DEFAULT_UI_MODE,
  loaded: false,
  retiredClassicNotice: false,
  load: async (storage, local) => {
    applyUiMode()
    // 遷移與提示只在主視窗（手機版也是 main）做，免得同時開的多個視窗各跳一次
    let notice = false
    if (isMainWindow()) {
      try {
        notice = await hasRetiredClassicMode(storage ?? await defaultStorage(), local === undefined ? defaultLocal() : local)
      } catch (error) {
        console.warn('[ui-mode] retired classic check failed:', error)
      }
    }
    set({ mode: DEFAULT_UI_MODE, loaded: true, retiredClassicNotice: notice })
  },
  acknowledgeRetiredClassic: async (storage, local) => {
    set({ retiredClassicNotice: false })
    await migrateRetiredClassicMode(storage ?? await defaultStorage(), local === undefined ? defaultLocal() : local)
  },
}))

/** @deprecated Fork（almanac ALMNC-111.9）：Classic 已移除，永遠回 true。ALMNC-111.9 後續段會移除呼叫端。 */
export function isUiV3(): boolean {
  return true
}

/** @deprecated Fork（almanac ALMNC-111.9）：Classic 已移除，永遠回 true。ALMNC-111.9 後續段會移除呼叫端。 */
export function useUiV3(): boolean {
  return true
}
