// Fork（almanac ALMNC-121）：總覽的「Artifact 審閱」區塊。HTTP 打真的本機假伺服器，設定與鑰匙圈換成記憶體實作。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { renderV3, screen, within } from '@/test/render-v3'
import { configureArtifactServerPorts, ARTIFACT_SERVER_SETTINGS_KEY, type ArtifactServerPorts } from '@/lib/artifact-server/settings'
import { closedPortUrl, nodeHttpFetch, startFakeArtifactServer, TEST_API_KEY, type FakeArtifactServer } from '@/lib/artifact-server/test-server'
import useArtifactServerStore from '@/stores/artifact-server'
import { useSettingsDialogStore } from '@/stores/settings-dialog'
import { ArtifactReviewSection } from './artifact-review-section'

const INITIAL = useArtifactServerStore.getState()

let server: FakeArtifactServer
let settingsFile: Record<string, unknown>
let keychain: Map<string, string>
let windows: { label: string, url: string, title: string }[]

function ports(): Partial<ArtifactServerPorts> {
  return {
    readSettings: async () => settingsFile[ARTIFACT_SERVER_SETTINGS_KEY],
    writeSettings: async (value) => { settingsFile[ARTIFACT_SERVER_SETTINGS_KEY] = value },
    readSecret: async () => keychain.get('key') ?? null,
    writeSecret: async (value) => { keychain.set('key', value) },
    deleteSecret: async () => { keychain.delete('key') },
    fetch: async () => nodeHttpFetch,
    openWindow: async (options) => { windows.push(options) },
  }
}

beforeEach(async () => {
  server = await startFakeArtifactServer()
  settingsFile = {}
  keychain = new Map()
  windows = []
  configureArtifactServerPorts(ports())
  useArtifactServerStore.setState(INITIAL, true)
})

afterEach(async () => {
  configureArtifactServerPorts(null)
  await server.close()
})

function configured(baseUrl = server.baseUrl, key = TEST_API_KEY) {
  settingsFile[ARTIFACT_SERVER_SETTINGS_KEY] = { baseUrl }
  keychain.set('key', key)
}

describe('ArtifactReviewSection', () => {
  it('還沒設定位址與金鑰時整塊不出現，也不發請求', async () => {
    renderV3(<ArtifactReviewSection />)
    await expect.poll(() => useArtifactServerStore.getState().loaded).toBe(true)
    expect(screen.queryByRole('heading', { name: 'Artifact 審閱' })).toBeNull()
    expect(server.requests).toEqual([])
  })

  it('列出有未解決留言串或新版本的 Artifact，數字與 API 一致；點一列用獨立視窗開審閱頁', async () => {
    configured()
    const { user } = renderV3(<ArtifactReviewSection />)

    const list = await screen.findByRole('list', { name: 'Artifact 審閱' })
    const rows = within(list).getAllByRole('button')
    expect(rows.map(row => row.getAttribute('aria-label'))).toEqual([
      '開啟「規格書.pdf」的審閱頁',
      '開啟「原型.html」的審閱頁',
      '開啟「週報.html」的審閱頁',
    ])
    expect(within(rows[0]).getByText(/5 則未解決留言串/)).toBeInTheDocument()
    expect(within(rows[0]).getByText(/新版本 v2/)).toBeInTheDocument()
    expect(within(rows[1]).getByText('3 則未解決留言串')).toBeInTheDocument()
    expect(within(rows[2]).getByText(/新版本 v4/)).toBeInTheDocument()
    expect(screen.getByText('共 9 則未解決')).toBeInTheDocument()

    await user.click(rows[1])
    await expect.poll(() => windows).toEqual([{
      label: 'artifact-review-prj_b-art_mock',
      url: `${server.baseUrl}/review?artifact=art_mock&project=prj_b&version=ver_art_mock&view=focus`,
      title: '審閱：原型.html',
    }])
  })

  it('服務沒開：顯示連不上與位址，按鈕打開 Artifact Server 設定', async () => {
    const down = await closedPortUrl()
    configured(down)
    const { user } = renderV3(<ArtifactReviewSection />)

    expect(await screen.findByText('連不上 Artifact Server')).toBeInTheDocument()
    expect(screen.getByText(`確認服務有在執行、位址正確（目前是 ${down}）。`)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '開啟 Artifact Server 設定' }))
    expect(useSettingsDialogStore.getState()).toMatchObject({ open: true, activeSection: 'artifactServer' })
  })

  it('金鑰錯誤（401）：顯示金鑰無效與修正提示', async () => {
    configured(server.baseUrl, 'revoked-key')
    renderV3(<ArtifactReviewSection />)
    expect(await screen.findByText('API 金鑰無效')).toBeInTheDocument()
    expect(screen.getByText('金鑰可能過期、被撤銷或貼錯了，到設定貼上新的金鑰。')).toBeInTheDocument()
  })

  it('重新整理再向 API 要一次', async () => {
    configured()
    const { user } = renderV3(<ArtifactReviewSection />)
    await screen.findByRole('list', { name: 'Artifact 審閱' })
    const before = server.requests.length
    await user.click(screen.getByRole('button', { name: '重新整理' }))
    await expect.poll(() => server.requests.length).toBe(before + 1)
  })
})
