// Fork（almanac ALMNC-122.12）：主視窗判斷。
import { afterEach, describe, expect, it, vi } from 'vitest'
import { currentWindowLabel, isMainWindow, MAIN_WINDOW_LABEL } from './window-role'

const tauri = (label: unknown) => ({ __TAURI_INTERNALS__: { metadata: { currentWindow: { label } } } })

describe('window role', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('label main 是主視窗', () => {
    expect(isMainWindow(tauri(MAIN_WINDOW_LABEL))).toBe(true)
    expect(currentWindowLabel(tauri('main'))).toBe('main')
  })

  it('獨立筆記、提案、速記視窗都不是主視窗', () => {
    expect(isMainWindow(tauri('editor-n-abc'))).toBe(false)
    expect(isMainWindow(tauri('proposal-collect_a_b-1234abcd'))).toBe(false)
    expect(isMainWindow(tauri('quick-record'))).toBe(false)
  })

  it('沒有 Tauri（瀏覽器預覽、測試）時當作唯一的主視窗', () => {
    expect(currentWindowLabel({})).toBeNull()
    expect(isMainWindow({})).toBe(true)
    expect(isMainWindow(undefined)).toBe(true)
  })

  it('只有 webview metadata 時讀 windowLabel；label 不是字串就當沒有', () => {
    expect(currentWindowLabel({ __TAURI_INTERNALS__: { metadata: { currentWebview: { windowLabel: 'editor-x' } } } })).toBe('editor-x')
    expect(currentWindowLabel(tauri(42))).toBeNull()
    expect(currentWindowLabel(tauri(''))).toBeNull()
  })

  it('不帶參數時讀目前的 window', () => {
    expect(isMainWindow()).toBe(true)
    vi.stubGlobal('window', tauri('editor-1'))
    expect(isMainWindow()).toBe(false)
    vi.stubGlobal('window', tauri('main'))
    expect(isMainWindow()).toBe(true)
  })
})

const emitTo = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('@tauri-apps/api/event', () => ({ emitTo }))

describe('requestMainWindowKick', () => {
  it('把「叫夥伴跑一輪」轉給主視窗，manual 照帶', async () => {
    const { requestMainWindowKick, MAIN_WINDOW_KICK_COMMANDER } = await import('./window-role')
    await requestMainWindowKick({ manual: true })
    await requestMainWindowKick()
    expect(emitTo).toHaveBeenNthCalledWith(1, 'main', MAIN_WINDOW_KICK_COMMANDER, { manual: true })
    expect(emitTo).toHaveBeenNthCalledWith(2, 'main', MAIN_WINDOW_KICK_COMMANDER, { manual: false })
  })

  it('送不出去（沒有 Tauri）也不丟錯', async () => {
    emitTo.mockRejectedValueOnce(new Error('no tauri'))
    const { requestMainWindowKick } = await import('./window-role')
    await expect(requestMainWindowKick()).resolves.toBeUndefined()
  })
})
