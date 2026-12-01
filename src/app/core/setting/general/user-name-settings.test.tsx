// Fork（almanac ALMNC-114）：設定「你的名字」——讀取、寫入（去空白）、清空（刪鍵）、名字不變不寫、寫入失敗退回、classic 不出現。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderV3, screen, waitFor } from '@/test/render-v3'
import { USER_NAME_KEY, useUserNameStore } from '@/lib/overview/user-name'
import { UserNameSettings } from './user-name-settings'

const store = vi.hoisted(() => ({
  data: new Map<string, unknown>(),
  get: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
  save: vi.fn(async () => {}),
}))
const notify = vi.hoisted(() => vi.fn())
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))

vi.mock('@tauri-apps/plugin-store', () => ({ Store: { load: async () => store } }))
vi.mock('@/lib/almanac-sync/notify', () => ({ notifyStoreKeyWritten: notify }))
vi.mock('sonner', () => ({ toast }))

beforeEach(() => {
  vi.clearAllMocks()
  store.data.clear()
  store.get.mockImplementation(async (key: string) => store.data.get(key))
  store.set.mockImplementation(async (key: string, value: unknown) => { store.data.set(key, value) })
  store.delete.mockImplementation(async (key: string) => store.data.delete(key))
  useUserNameStore.setState({ name: '', ready: false })
})

function field() {
  return screen.getByRole('textbox', { name: '你的名字' })
}

describe('設定：你的名字', () => {
  it('讀出已存的名字', async () => {
    store.data.set(USER_NAME_KEY, 'Scott')
    renderV3(<UserNameSettings />)
    await waitFor(() => expect(field()).toHaveValue('Scott'))
    expect(field()).toBeEnabled()
  })

  it('輸入後離開欄位：去掉前後空白寫進 store.json，招呼語用的 store 立刻更新，排設定同步', async () => {
    const { user } = renderV3(<UserNameSettings />)
    await waitFor(() => expect(field()).toBeEnabled())
    await user.type(field(), '  Scott  ')
    await user.tab()

    await waitFor(() => expect(store.set).toHaveBeenCalledWith(USER_NAME_KEY, 'Scott'))
    expect(store.save).toHaveBeenCalledOnce()
    expect(notify).toHaveBeenCalledWith(USER_NAME_KEY)
    expect(useUserNameStore.getState().name).toBe('Scott')
    expect(field()).toHaveValue('Scott')
    expect(toast.success).toHaveBeenCalledWith('已更新招呼語的名字')
  })

  it('按 Enter 也會存', async () => {
    const { user } = renderV3(<UserNameSettings />)
    await waitFor(() => expect(field()).toBeEnabled())
    await user.type(field(), 'Mia{Enter}')
    await waitFor(() => expect(store.set).toHaveBeenCalledWith(USER_NAME_KEY, 'Mia'))
  })

  it('清空：刪掉 userName 鍵，招呼語只打招呼', async () => {
    store.data.set(USER_NAME_KEY, 'Scott')
    const { user } = renderV3(<UserNameSettings />)
    await waitFor(() => expect(field()).toHaveValue('Scott'))
    await user.clear(field())
    await user.tab()

    await waitFor(() => expect(store.delete).toHaveBeenCalledWith(USER_NAME_KEY))
    expect(store.data.has(USER_NAME_KEY)).toBe(false)
    expect(useUserNameStore.getState().name).toBe('')
    expect(toast.success).toHaveBeenCalledWith('已清除名字，招呼語只打招呼')
  })

  it('名字沒變（只多了空白）：不寫入', async () => {
    store.data.set(USER_NAME_KEY, 'Scott')
    const { user } = renderV3(<UserNameSettings />)
    await waitFor(() => expect(field()).toHaveValue('Scott'))
    await user.type(field(), '   ')
    await user.tab()
    expect(store.set).not.toHaveBeenCalled()
    expect(field()).toHaveValue('Scott')
  })

  it('寫入失敗：提示錯誤，欄位退回原本的名字', async () => {
    store.data.set(USER_NAME_KEY, 'Scott')
    store.save.mockRejectedValueOnce(new Error('disk full'))
    const { user } = renderV3(<UserNameSettings />)
    await waitFor(() => expect(field()).toHaveValue('Scott'))
    await user.clear(field())
    await user.type(field(), 'Mia')
    await user.tab()
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('名字沒有存成功，請再試一次。'))
    expect(field()).toHaveValue('Scott')
    expect(useUserNameStore.getState().name).toBe('Scott')
  })

  it('classic 不出現', () => {
    renderV3(<UserNameSettings />, { mode: 'classic' })
    expect(screen.queryByRole('textbox', { name: '你的名字' })).not.toBeInTheDocument()
  })
})
