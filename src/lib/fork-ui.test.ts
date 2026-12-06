// @vitest-environment jsdom
// Fork（almanac ALMNC-111.9）：Classic 介面已移除——一律 v3、舊 classic 值遷移、提示只一次。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_UI_MODE,
  UI_MODE_BOOT_SCRIPT,
  UI_MODE_KEY,
  applyUiMode,
  hasRetiredClassicMode,
  isUiV3,
  migrateRetiredClassicMode,
  useUiModeStore,
  useUiV3,
} from './fork-ui'

function memoryStorage(initial: Record<string, unknown> = {}) {
  const data = { ...initial }
  let saves = 0
  return {
    data,
    get saves() { return saves },
    get: async (key: string) => data[key],
    set: async (key: string, value: unknown) => { data[key] = value },
    save: async () => { saves += 1 },
  }
}

function memoryLocal(initial: Record<string, string> = {}) {
  const data: Record<string, string> = { ...initial }
  return {
    data,
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => { data[key] = value },
  }
}

describe('ui mode（Classic 已移除）', () => {
  beforeEach(() => {
    useUiModeStore.setState({ mode: DEFAULT_UI_MODE, loaded: false, retiredClassicNotice: false })
    document.documentElement.dataset.ui = ''
  })

  it('useUiV3／isUiV3 永遠 true，store 的 mode 怎麼設都一樣', () => {
    expect(DEFAULT_UI_MODE).toBe('v3')
    expect(isUiV3()).toBe(true)
    expect(useUiV3()).toBe(true)
    useUiModeStore.setState({ mode: 'classic' })
    expect(isUiV3()).toBe(true)
    expect(useUiV3()).toBe(true)
  })

  it('data-ui 一律 v3，首屏腳本直接設 v3、不讀存的值', () => {
    applyUiMode()
    expect(document.documentElement.dataset.ui).toBe('v3')
    document.documentElement.dataset.ui = ''
    // 首屏腳本就算 localStorage 存著 classic 也設 v3
    new Function(UI_MODE_BOOT_SCRIPT)()
    expect(document.documentElement.dataset.ui).toBe('v3')
    expect(UI_MODE_BOOT_SCRIPT).not.toContain('localStorage')
    expect(UI_MODE_BOOT_SCRIPT).not.toContain('classic')
  })

  it('store 不再提供切換或跨視窗同步', () => {
    const state = useUiModeStore.getState() as unknown as Record<string, unknown>
    expect(state.setMode).toBeUndefined()
    expect(state.syncFromOtherWindow).toBeUndefined()
  })

  it('遷移：store.json 存 classic → 改寫成 v3 並回 true；再跑一次回 false', async () => {
    const storage = memoryStorage({ [UI_MODE_KEY]: 'classic' })
    const local = memoryLocal()
    expect(await hasRetiredClassicMode(storage, local)).toBe(true)
    expect(await migrateRetiredClassicMode(storage, local)).toBe(true)
    expect(storage.data[UI_MODE_KEY]).toBe('v3')
    expect(storage.saves).toBe(1)
    expect(await hasRetiredClassicMode(storage, local)).toBe(false)
    expect(await migrateRetiredClassicMode(storage, local)).toBe(false)
    expect(storage.saves).toBe(1)
  })

  it('遷移：只有 localStorage 存 classic 也算，改寫 localStorage、不動 store.json', async () => {
    const storage = memoryStorage()
    const local = memoryLocal({ [UI_MODE_KEY]: 'classic' })
    expect(await hasRetiredClassicMode(storage, local)).toBe(true)
    expect(await migrateRetiredClassicMode(storage, local)).toBe(true)
    expect(local.data[UI_MODE_KEY]).toBe('v3')
    expect(storage.data[UI_MODE_KEY]).toBeUndefined()
    expect(storage.saves).toBe(0)
  })

  it('遷移：沒存過或存 v3 不提示、不寫入', async () => {
    for (const initial of [{}, { [UI_MODE_KEY]: 'v3' }, { [UI_MODE_KEY]: 'nonsense' }]) {
      const storage = memoryStorage(initial)
      expect(await hasRetiredClassicMode(storage, null)).toBe(false)
      expect(await migrateRetiredClassicMode(storage, null)).toBe(false)
      expect(storage.saves).toBe(0)
    }
  })

  it('localStorage 讀寫丟錯時不擋啟動', async () => {
    const broken = {
      getItem: () => { throw new Error('denied') },
      setItem: () => { throw new Error('denied') },
    }
    const storage = memoryStorage({ [UI_MODE_KEY]: 'classic' })
    expect(await hasRetiredClassicMode(storage, broken)).toBe(true)
    expect(await migrateRetiredClassicMode(storage, broken)).toBe(true)
    expect(storage.data[UI_MODE_KEY]).toBe('v3')
  })

  it('load：存過 classic 的使用者進 v3 並標記要提示；確認後改寫成 v3，下次啟動不再提示', async () => {
    const storage = memoryStorage({ [UI_MODE_KEY]: 'classic' })
    const local = memoryLocal({ [UI_MODE_KEY]: 'classic' })

    await useUiModeStore.getState().load(storage, local)
    expect(useUiModeStore.getState()).toMatchObject({ mode: 'v3', loaded: true, retiredClassicNotice: true })
    expect(document.documentElement.dataset.ui).toBe('v3')
    // 提示還沒顯示前不改寫
    expect(storage.data[UI_MODE_KEY]).toBe('classic')

    await useUiModeStore.getState().acknowledgeRetiredClassic(storage, local)
    expect(useUiModeStore.getState().retiredClassicNotice).toBe(false)
    expect(storage.data[UI_MODE_KEY]).toBe('v3')
    expect(local.data[UI_MODE_KEY]).toBe('v3')

    // 模擬重新啟動
    useUiModeStore.setState({ loaded: false, retiredClassicNotice: false })
    await useUiModeStore.getState().load(storage, local)
    expect(useUiModeStore.getState()).toMatchObject({ mode: 'v3', loaded: true, retiredClassicNotice: false })
  })

  it('load：新使用者不提示', async () => {
    await useUiModeStore.getState().load(memoryStorage(), memoryLocal())
    expect(useUiModeStore.getState()).toMatchObject({ mode: 'v3', loaded: true, retiredClassicNotice: false })
  })

  it('load：非主視窗不做遷移判斷，只標記載入完成', async () => {
    const tauriWindow = window as unknown as { __TAURI_INTERNALS__?: unknown }
    tauriWindow.__TAURI_INTERNALS__ = { metadata: { currentWindow: { label: 'quick-record' } } }
    try {
      await useUiModeStore.getState().load(memoryStorage({ [UI_MODE_KEY]: 'classic' }), memoryLocal())
      expect(useUiModeStore.getState()).toMatchObject({ loaded: true, retiredClassicNotice: false })
    } finally {
      delete tauriWindow.__TAURI_INTERNALS__
    }
  })

  it('讀 store.json 失敗時照樣標記載入完成（背景服務不會卡住）', async () => {
    const failing = { get: async () => { throw new Error('boom') }, set: async () => {}, save: async () => {} }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await useUiModeStore.getState().load(failing, null)
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
    expect(useUiModeStore.getState()).toMatchObject({ loaded: true, retiredClassicNotice: false })
  })
})
