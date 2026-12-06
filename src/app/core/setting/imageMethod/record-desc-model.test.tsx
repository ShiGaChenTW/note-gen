// Fork（almanac ALMNC-111.2）：記錄描述模型（markDesc，Classic #38）的 V3 入口在影像辨識分頁；
// 讀寫 store.json 的 markDescModel（和記錄分頁同一個鍵，src/lib/ai/description.ts 讀的也是它），classic 下不重複顯示。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderV3, screen, waitFor } from '@/test/render-v3'
import { RecordDescModelSection } from './record-desc-model'

const store = vi.hoisted(() => ({
  data: new Map<string, unknown>(),
  get: vi.fn(),
  set: vi.fn(),
  save: vi.fn(async () => {}),
}))

vi.mock('@tauri-apps/plugin-store', () => ({ Store: { load: async () => store } }))

beforeEach(() => {
  vi.clearAllMocks()
  store.data.clear()
  store.data.set('aiModelList', [{
    key: 'provider-a',
    title: 'Provider A',
    baseURL: 'https://example.invalid/v1',
    models: [
      { id: 'm1', model: 'chat-one', modelType: 'chat' },
      { id: 'm2', model: 'chat-two', modelType: 'chat' },
    ],
  }])
  store.data.set('markDescModel', 'm1')
  store.get.mockImplementation(async (key: string) => store.data.get(key))
  store.set.mockImplementation(async (key: string, value: unknown) => { store.data.set(key, value) })
})

describe('影像辨識分頁：記錄描述模型入口（ALMNC-111.2）', () => {
  it('V3 顯示記錄描述模型，讀出 markDescModel 既有值', async () => {
    renderV3(<RecordDescModelSection />)

    expect(screen.getByText('記錄描述')).toBeInTheDocument()
    expect(await screen.findByRole('combobox')).toHaveTextContent('chat-one(Provider A)')
    expect(store.get).toHaveBeenCalledWith('markDescModel')
  })

  it('改選模型寫回同一個 markDescModel 鍵', async () => {
    const { user } = renderV3(<RecordDescModelSection />)
    const combobox = await screen.findByRole('combobox')
    await waitFor(() => expect(combobox).toHaveTextContent('chat-one(Provider A)'))

    await user.click(combobox)
    await user.click(await screen.findByRole('option', { name: /chat-two/ }))

    await waitFor(() => expect(store.set).toHaveBeenCalledWith('markDescModel', 'm2'))
    expect(store.save).toHaveBeenCalled()
  })

  it('classic 不顯示（classic 在記錄分頁）', () => {
    renderV3(<RecordDescModelSection />, { mode: 'classic' })
    expect(screen.queryByText('記錄描述')).not.toBeInTheDocument()
    expect(store.get).not.toHaveBeenCalled()
  })
})
