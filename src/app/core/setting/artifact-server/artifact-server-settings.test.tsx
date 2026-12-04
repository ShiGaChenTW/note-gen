// Fork（almanac ALMNC-121）：設定 › Artifact Server。位址與金鑰交給 Tauri 端的安全儲存；只在新介面出現。
// Tauri 指令用 mockIPC 模擬（test-ipc.ts）。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { renderV3, screen } from '@/test/render-v3'
import { installFakeTauri, TEST_API_KEY, uninstallFakeTauri, type FakeTauri } from '@/lib/artifact-server/test-ipc'
import useArtifactServerStore from '@/stores/artifact-server'
import { isV3OnlySettingSection, settingSections } from '@/stores/settings-dialog'
import baseConfig from '../config'
import ArtifactServerSettingPage from './page'

const INITIAL = useArtifactServerStore.getState()
const ADDRESS = 'http://127.0.0.1:18792'

let fake: FakeTauri

beforeEach(() => {
  fake = installFakeTauri()
  useArtifactServerStore.setState(INITIAL, true)
})

afterEach(() => uninstallFakeTauri())

describe('Artifact Server 設定頁', () => {
  it('是擴充群組裡只在新介面出現的分頁', () => {
    expect(settingSections).toContain('artifactServer')
    expect(isV3OnlySettingSection('artifactServer')).toBe(true)
    expect(baseConfig).toContainEqual(expect.objectContaining({ anchor: 'artifactServer', v3Only: true }))
  })

  it('classic 介面不顯示內容', () => {
    renderV3(<ArtifactServerSettingPage />, { mode: 'classic' })
    expect(screen.queryByRole('textbox', { name: '位址' })).toBeNull()
  })

  it('儲存後金鑰交給 Tauri 端，金鑰欄位清空；測試連線顯示結果', async () => {
    const { user } = renderV3(<ArtifactServerSettingPage />)
    const address = await screen.findByRole('textbox', { name: '位址' })
    expect(address).toHaveValue('http://127.0.0.1:8792')
    const save = screen.getByRole('button', { name: '儲存' })
    expect(save).toBeDisabled()

    await user.clear(address)
    await user.type(address, ADDRESS)
    const key = screen.getByLabelText('API 金鑰')
    await user.type(key, TEST_API_KEY)
    await user.click(save)

    await expect.poll(() => fake.secure).toEqual({ baseUrl: ADDRESS, apiKey: TEST_API_KEY })
    expect(key).toHaveValue('')
    expect(await screen.findByText('已存在系統安全儲存。要換新的就貼上後按儲存。')).toBeInTheDocument()
    expect(JSON.stringify(useArtifactServerStore.getState())).not.toContain(TEST_API_KEY)

    await user.click(screen.getByRole('button', { name: '測試連線' }))
    expect(await screen.findByText('連線正常：3 個 Artifact 有未解決留言串或新版本。')).toBeInTheDocument()
  })

  it('金鑰格式不對時不能儲存', async () => {
    const { user } = renderV3(<ArtifactServerSettingPage />)
    await user.type(await screen.findByLabelText('API 金鑰'), 'has space')
    expect(screen.getByText('金鑰格式不對：只能有英數字與 . _ ~ -。')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '儲存' })).toBeDisabled()
  })

  it('連線失敗時顯示原因', async () => {
    fake.secure = { baseUrl: ADDRESS, apiKey: TEST_API_KEY }
    fake.insights = { failure: { kind: 'unauthorized', status: 401 } }
    const { user } = renderV3(<ArtifactServerSettingPage />)
    await user.click(await screen.findByRole('button', { name: '測試連線' }))
    expect(await screen.findByText(/API 金鑰無效：/)).toBeInTheDocument()
  })
})
