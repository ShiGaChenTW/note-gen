// Fork（almanac ALMNC-121）：設定 › Artifact Server。位址進設定檔、金鑰只進鑰匙圈；只在新介面出現。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { renderV3, screen } from '@/test/render-v3'
import { configureArtifactServerPorts, ARTIFACT_SERVER_SETTINGS_KEY, type ArtifactServerPorts } from '@/lib/artifact-server/settings'
import { nodeHttpFetch, startFakeArtifactServer, TEST_API_KEY, type FakeArtifactServer } from '@/lib/artifact-server/test-server'
import useArtifactServerStore from '@/stores/artifact-server'
import { isV3OnlySettingSection, settingSections } from '@/stores/settings-dialog'
import baseConfig from '../config'
import ArtifactServerSettingPage from './page'

const INITIAL = useArtifactServerStore.getState()

let server: FakeArtifactServer
let settingsFile: Record<string, unknown>
let keychain: Map<string, string>

beforeEach(async () => {
  server = await startFakeArtifactServer()
  settingsFile = {}
  keychain = new Map()
  const ports: Partial<ArtifactServerPorts> = {
    readSettings: async () => settingsFile[ARTIFACT_SERVER_SETTINGS_KEY],
    writeSettings: async (value) => { settingsFile[ARTIFACT_SERVER_SETTINGS_KEY] = value },
    readSecret: async () => keychain.get('key') ?? null,
    writeSecret: async (value) => { keychain.set('key', value) },
    deleteSecret: async () => { keychain.delete('key') },
    fetch: async () => nodeHttpFetch,
  }
  configureArtifactServerPorts(ports)
  useArtifactServerStore.setState(INITIAL, true)
})

afterEach(async () => {
  configureArtifactServerPorts(null)
  await server.close()
})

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

  it('儲存後金鑰進鑰匙圈、設定檔只有位址，金鑰欄位清空；測試連線顯示結果', async () => {
    const { user } = renderV3(<ArtifactServerSettingPage />)
    const address = await screen.findByRole('textbox', { name: '位址' })
    expect(address).toHaveValue('http://127.0.0.1:8792')
    const save = screen.getByRole('button', { name: '儲存' })
    expect(save).toBeDisabled()

    await user.clear(address)
    await user.type(address, server.baseUrl)
    const key = screen.getByLabelText('API 金鑰')
    await user.type(key, TEST_API_KEY)
    await user.click(save)

    await expect.poll(() => keychain.get('key')).toBe(TEST_API_KEY)
    expect(settingsFile).toEqual({ [ARTIFACT_SERVER_SETTINGS_KEY]: { baseUrl: server.baseUrl } })
    expect(key).toHaveValue('')
    expect(await screen.findByText('已存在系統鑰匙圈。要換新的就貼上後按儲存。')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '測試連線' }))
    expect(await screen.findByText('連線正常：3 個 Artifact 有未解決留言串或新版本。')).toBeInTheDocument()
  })

  it('金鑰格式不對時不能儲存', async () => {
    const { user } = renderV3(<ArtifactServerSettingPage />)
    await user.type(await screen.findByLabelText('API 金鑰'), 'has space')
    expect(screen.getByText('金鑰格式不對：只能有英數字與 . _ ~ -。')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '儲存' })).toBeDisabled()
  })
})
