// ALMNC-109：進階設定的A2UI 即時頁面實驗開關。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderV3, screen, waitFor } from '@/test/render-v3'
import useSettingStore from '@/stores/setting'
import { AdvancedSettings } from './advanced-settings'

const platform = vi.hoisted(() => ({ tauri: true, mobile: false }))
const store = vi.hoisted(() => ({
  get: vi.fn(async () => undefined),
  set: vi.fn(async () => {}),
  save: vi.fn(async () => {}),
}))

vi.mock('@/lib/check', () => ({ checkIsTauri: () => platform.tauri, isMobileDevice: () => platform.mobile }))
vi.mock('@tauri-apps/plugin-store', () => ({ Store: { load: async () => store } }))
vi.mock('@/lib/developer-tools', () => ({ openDeveloperTools: vi.fn(), supportsNativeDeveloperTools: () => false }))
vi.mock('./system-permissions', () => ({ SystemPermissions: () => null }))
vi.mock('./app-lock-settings', () => ({ AppLockSettings: () => null }))
vi.mock('./developer-diagnostics', () => ({ DeveloperDiagnostics: () => null }))
vi.mock('./config-file-actions', () => ({ ConfigFileActions: () => null }))

const NAME = '即時頁面 A2UI（實驗）'

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(platform, { tauri: true, mobile: false })
  useSettingStore.setState({ almanacLivePagesA2uiV1: false })
})

describe('AdvancedSettings A2UI 即時頁面實驗開關', () => {
  it('預設關閉，開啟後寫進本機設定', async () => {
    expect(useSettingStore.getInitialState().almanacLivePagesA2uiV1).toBe(false)
    const { user } = renderV3(<AdvancedSettings />)

    const toggle = screen.getByRole('switch', { name: NAME })
    expect(toggle).not.toBeChecked()
    await user.click(toggle)

    expect(toggle).toBeChecked()
    expect(useSettingStore.getState().almanacLivePagesA2uiV1).toBe(true)
    await waitFor(() => expect(store.set).toHaveBeenCalledWith('almanacLivePagesA2uiV1', true))
    await waitFor(() => expect(store.save).toHaveBeenCalled())
  })

  it.each([
    ['classic', 'classic' as const, {}],
    ['行動裝置', 'v3' as const, { mobile: true }],
    ['純瀏覽器', 'v3' as const, { tauri: false }],
  ])('%s 不出現開關', (_name, mode, change) => {
    Object.assign(platform, change)
    renderV3(<AdvancedSettings />, { mode })

    expect(screen.queryByRole('switch', { name: NAME })).not.toBeInTheDocument()
  })
})
