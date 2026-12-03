// Fork（almanac ALMNC-121）：總覽的「Artifact 審閱」區塊。Tauri 指令用 mockIPC 模擬（test-ipc.ts）。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { renderV3, screen, within } from '@/test/render-v3'
import {
  installFakeTauri, TEST_API_KEY, TEST_BASE_URL, uninstallFakeTauri, type FakeTauri,
} from '@/lib/artifact-server/test-ipc'
import useArtifactServerStore from '@/stores/artifact-server'
import { useSettingsDialogStore } from '@/stores/settings-dialog'
import { ArtifactReviewSection } from './artifact-review-section'

const INITIAL = useArtifactServerStore.getState()

let fake: FakeTauri

beforeEach(() => {
  fake = installFakeTauri()
  useArtifactServerStore.setState(INITIAL, true)
})

afterEach(() => uninstallFakeTauri())

function configured() {
  fake.secure = { baseUrl: TEST_BASE_URL, apiKey: TEST_API_KEY }
}

const insightCalls = () => fake.calls.filter(call => call.cmd === 'artifact_server_insights').length

describe('ArtifactReviewSection', () => {
  it('還沒設定位址與金鑰時整塊不出現，也不發請求', async () => {
    renderV3(<ArtifactReviewSection />)
    await expect.poll(() => useArtifactServerStore.getState().loaded).toBe(true)
    expect(screen.queryByRole('heading', { name: 'Artifact 審閱' })).toBeNull()
    expect(insightCalls()).toBe(0)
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
    await expect.poll(() => fake.windows).toEqual([{ projectId: 'prj_b', artifactId: 'art_mock', title: '審閱：原型.html' }])
  })

  it('服務沒開：顯示連不上與位址，按鈕打開 Artifact Server 設定', async () => {
    configured()
    fake.insights = { failure: { kind: 'unreachable', status: null } }
    const { user } = renderV3(<ArtifactReviewSection />)

    expect(await screen.findByText('連不上 Artifact Server')).toBeInTheDocument()
    expect(screen.getByText(`確認服務有在執行、位址正確（目前是 ${TEST_BASE_URL}）。`)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '開啟 Artifact Server 設定' }))
    expect(useSettingsDialogStore.getState()).toMatchObject({ open: true, activeSection: 'artifactServer' })
  })

  it('金鑰錯誤（401）：顯示金鑰無效與修正提示', async () => {
    configured()
    fake.insights = { failure: { kind: 'unauthorized', status: 401 } }
    renderV3(<ArtifactReviewSection />)
    expect(await screen.findByText('API 金鑰無效')).toBeInTheDocument()
    expect(screen.getByText('金鑰可能過期、被撤銷或貼錯了，到設定貼上新的金鑰。')).toBeInTheDocument()
  })

  it('重新整理再向 API 要一次', async () => {
    configured()
    const { user } = renderV3(<ArtifactReviewSection />)
    await screen.findByRole('list', { name: 'Artifact 審閱' })
    const before = insightCalls()
    await user.click(screen.getByRole('button', { name: '重新整理' }))
    await expect.poll(insightCalls).toBe(before + 1)
  })
})
