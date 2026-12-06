// Fork（almanac ALMNC-111.9）：存過 classic 的使用者第一次啟動時提示「Classic 已移除」，顯示後改寫成 v3，之後不再提示。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderV3, waitFor } from '@/test/render-v3'
import { UI_MODE_KEY, useUiModeStore } from '@/lib/fork-ui'
import { RetiredClassicNotice, UiModeSync } from './ui-mode'

const store = vi.hoisted(() => ({
  data: new Map<string, unknown>(),
  get: vi.fn(),
  set: vi.fn(),
  save: vi.fn(async () => {}),
}))
const toast = vi.hoisted(() => ({ info: vi.fn() }))

vi.mock('@tauri-apps/plugin-store', () => ({ Store: { load: async () => store } }))
vi.mock('sonner', () => ({ toast }))

const MESSAGE = 'Classic 介面已移除，現在一律使用新介面。'

function App() {
  return <><UiModeSync /><RetiredClassicNotice /></>
}

beforeEach(() => {
  vi.clearAllMocks()
  store.data.clear()
  store.get.mockImplementation(async (key: string) => store.data.get(key))
  store.set.mockImplementation(async (key: string, value: unknown) => { store.data.set(key, value) })
  window.localStorage.clear()
  useUiModeStore.setState({ mode: 'v3', loaded: false, retiredClassicNotice: false })
})

describe('RetiredClassicNotice', () => {
  it('store.json 存 classic：進 v3、提示一次並改寫成 v3；重新啟動不再提示', async () => {
    store.data.set(UI_MODE_KEY, 'classic')
    window.localStorage.setItem(UI_MODE_KEY, 'classic')

    const first = renderV3(<App />)
    await waitFor(() => expect(toast.info).toHaveBeenCalledTimes(1))
    expect(toast.info).toHaveBeenCalledWith(MESSAGE, expect.objectContaining({ id: expect.any(String) }))
    await waitFor(() => expect(store.data.get(UI_MODE_KEY)).toBe('v3'))
    expect(window.localStorage.getItem(UI_MODE_KEY)).toBe('v3')
    expect(document.documentElement.dataset.ui).toBe('v3')
    expect(useUiModeStore.getState().retiredClassicNotice).toBe(false)
    first.unmount()

    // 重新啟動
    useUiModeStore.setState({ loaded: false, retiredClassicNotice: false })
    renderV3(<App />)
    await waitFor(() => expect(useUiModeStore.getState().loaded).toBe(true))
    await act(async () => {})
    expect(toast.info).toHaveBeenCalledTimes(1)
  })

  it('沒存過 classic 的使用者不提示、不寫入', async () => {
    renderV3(<App />)
    await waitFor(() => expect(useUiModeStore.getState().loaded).toBe(true))
    await act(async () => {})
    expect(toast.info).not.toHaveBeenCalled()
    expect(store.set).not.toHaveBeenCalled()
  })

  it('英文語系用英文提示', async () => {
    store.data.set(UI_MODE_KEY, 'classic')
    renderV3(<App />, { locale: 'en' })
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith(
      'The Classic interface has been removed. The new interface is now always used.',
      expect.anything(),
    ))
  })
})
