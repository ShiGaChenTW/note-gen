// ALMNC-110.1：進階設定的「可自訂區塊（實驗）」開關。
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


const NAME = '可自訂區塊（實驗）'

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(platform, { tauri: true, mobile: false })
  useSettingStore.setState({ almanacUiSlotsV1: false, almanacUiSlotsDomainPageV1: false, almanacLivePagesV1: false })
})

describe('AdvancedSettings 可自訂區塊開關', () => {
  it('預設關閉，開啟後寫進本機設定，且跟即時頁面旗標分開', async () => {
    expect(useSettingStore.getInitialState().almanacUiSlotsV1).toBe(false)
    const { user } = renderV3(<AdvancedSettings />)

    const toggle = screen.getByRole('switch', { name: NAME })
    expect(toggle).not.toBeChecked()
    await user.click(toggle)

    expect(toggle).toBeChecked()
    expect(useSettingStore.getState().almanacUiSlotsV1).toBe(true)
    expect(useSettingStore.getState().almanacLivePagesV1).toBe(false)
    expect(screen.getByRole('switch', { name: '即時頁面（實驗）' })).not.toBeChecked()
    await waitFor(() => expect(store.set).toHaveBeenCalledWith('almanacUiSlotsV1', true))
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
  // ALMNC-110.3：領域頁整頁的子旗標只在可自訂區塊打開時出現，預設關閉、另外存。
  it('「領域頁整頁可改」子旗標：可自訂區塊打開才出現，預設關閉，開啟後寫進本機設定', async () => {
    expect(useSettingStore.getInitialState().almanacUiSlotsDomainPageV1).toBe(false)
    const { user } = renderV3(<AdvancedSettings />)
    expect(screen.queryByRole('switch', { name: '領域頁整頁可改（實驗）' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('switch', { name: NAME }))

    const page = await screen.findByRole('switch', { name: '領域頁整頁可改（實驗）' })
    expect(page).not.toBeChecked()
    await user.click(page)
    expect(page).toBeChecked()
    expect(useSettingStore.getState().almanacUiSlotsDomainPageV1).toBe(true)
    await waitFor(() => expect(store.set).toHaveBeenCalledWith('almanacUiSlotsDomainPageV1', true))

    await user.click(screen.getByRole('switch', { name: NAME }))
    expect(screen.queryByRole('switch', { name: '領域頁整頁可改（實驗）' })).not.toBeInTheDocument()
    // 子旗標的值保留，但沒有可自訂區塊就不生效（見 useDomainPageMode）
    expect(useSettingStore.getState().almanacUiSlotsDomainPageV1).toBe(true)
  })
})
