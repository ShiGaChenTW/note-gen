// Fork（almanac ALMNC-121）：總覽的「Artifact 審閱」區塊。
// Artifact Server 的 HTTP、API 金鑰與審閱視窗都在 Tauri 端（src-tauri/src/artifact_server.rs），
// 這裡在 tauri-mock 之上再包一層 invoke，只攔 artifact_server_* 指令，回傳交給 Node 端的情境決定：
// - 正常清單：項目、數字與 insights 回應一致；點一列呼叫 artifact_server_open_review（帶 project、artifact、視窗標題）。
// - 服務沒開：區塊顯示「連不上 Artifact Server」與目前位址，總覽其他區塊照常。
import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

const BASE_URL = 'http://127.0.0.1:8792'

type Scenario = 'ok' | 'down'

interface ArtifactCall {
  cmd: string
  args: Record<string, unknown>
}

function insights() {
  const now = Date.now()
  const hoursAgo = (hours: number) => new Date(now - hours * 3_600_000).toISOString()
  return {
    insights: {
      generatedAt: hoursAgo(0),
      projectId: null,
      since: hoursAgo(24 * 7),
      window: '7d',
      overview: {
        artifactCount: 4,
        recentArtifacts: [
          { artifactId: 'art_report', projectId: 'prj_a', name: '週報.html', latestVersionAt: hoursAgo(2), latestVersionNumber: 4 },
          { artifactId: 'art_spec', projectId: 'prj_a', name: '規格書.pdf', latestVersionAt: hoursAgo(30), latestVersionNumber: 2 },
          { artifactId: 'art_old', projectId: 'prj_b', name: '舊簡報.html', latestVersionAt: hoursAgo(24 * 20), latestVersionNumber: 7 },
        ],
      },
      review: {
        openThreads: 9,
        openThreadsByArtifact: [
          { artifactId: 'art_spec', projectId: 'prj_a', name: '規格書.pdf', openThreads: 5 },
          { artifactId: 'art_mock', projectId: 'prj_b', name: '原型.html', openThreads: 3 },
        ],
      },
    },
  }
}

let mock: TauriMockController
let scenario: Scenario
let calls: ArtifactCall[]

/** 模擬 Tauri 端：已設定位址與金鑰；金鑰本身不會出現在任何回傳值。 */
function artifactServer(cmd: string, args: Record<string, unknown>): { ok: true, value: unknown } | { ok: false, failure: { kind: string, status: number | null } } {
  calls.push({ cmd, args })
  switch (cmd) {
    case 'artifact_server_config':
      return { ok: true, value: { baseUrl: BASE_URL, hasKey: true } }
    case 'artifact_server_insights':
      return scenario === 'ok'
        ? { ok: true, value: insights() }
        : { ok: false, failure: { kind: 'unreachable', status: null } }
    case 'artifact_server_open_review':
      return { ok: true, value: null }
    default:
      return { ok: false, failure: { kind: 'unreachable', status: null } }
  }
}

async function installArtifactServerMock(page: Page) {
  await page.exposeFunction('__e2eArtifactServer', (cmd: string, args: Record<string, unknown>) => artifactServer(cmd, args ?? {}))
  // tauri-mock 的 init script 先跑、定義好 __TAURI_INTERNALS__；這裡再包一層，只攔 artifact_server_*。
  await page.addInitScript(() => {
    type Result = { ok: true, value: unknown } | { ok: false, failure: unknown }
    const internals = (window as unknown as { __TAURI_INTERNALS__: { invoke: (cmd: string, args?: unknown, options?: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__
    const bridge = (window as unknown as { __e2eArtifactServer: (cmd: string, args: unknown) => Promise<Result> }).__e2eArtifactServer
    const original = internals.invoke.bind(internals)
    internals.invoke = async (cmd, args, options) => {
      if (!cmd.startsWith('artifact_server_')) return original(cmd, args, options)
      const result = await bridge(cmd, args ?? {})
      if (result.ok) return result.value
      throw result.failure
    }
  })
}

async function openOverview(page: Page) {
  await page.goto('/core/main')
  await waitForMainBoot(page)
}

function overview(page: Page) {
  return page.getByRole('region', { name: '總覽' })
}

test.beforeEach(async ({ page }) => {
  scenario = 'ok'
  calls = []
  mock = await setupTauriMock(page)
  await installArtifactServerMock(page)
})

test.afterEach(() => {
  mock?.dispose()
})

test('正常清單：項目與數字和 API 一致，點一列用獨立視窗開審閱頁', async ({ page }) => {
  await openOverview(page)
  const root = overview(page)

  const list = root.getByRole('list', { name: 'Artifact 審閱' })
  await expect(list).toBeVisible()
  const rows = list.getByRole('button')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(0)).toHaveAccessibleName('開啟「規格書.pdf」的審閱頁')
  await expect(rows.nth(0)).toContainText('5 則未解決留言串')
  await expect(rows.nth(0)).toContainText('新版本 v2')
  await expect(rows.nth(1)).toHaveAccessibleName('開啟「原型.html」的審閱頁')
  await expect(rows.nth(1)).toContainText('3 則未解決留言串')
  await expect(rows.nth(2)).toHaveAccessibleName('開啟「週報.html」的審閱頁')
  await expect(rows.nth(2)).toContainText('新版本 v4')
  // 20 天前的版本不在 7 天視窗內
  await expect(list).not.toContainText('舊簡報.html')
  await expect(root.getByText('共 9 則未解決')).toBeVisible()

  await rows.nth(1).click()
  await expect.poll(() => calls.filter(call => call.cmd === 'artifact_server_open_review')).toEqual([{
    cmd: 'artifact_server_open_review',
    args: { projectId: 'prj_b', artifactId: 'art_mock', title: '審閱：原型.html' },
  }])
  // 前端從不經手金鑰：任何指令都沒有 apiKey 參數
  expect(calls.every(call => !('apiKey' in call.args))).toBe(true)
})

test('服務沒開：區塊顯示連不上與位址，總覽其他區塊不受影響', async ({ page }) => {
  scenario = 'down'
  await openOverview(page)
  const root = overview(page)

  await expect(root.getByText('連不上 Artifact Server')).toBeVisible()
  await expect(root.getByText(`確認服務有在執行、位址正確（目前是 ${BASE_URL}）。`)).toBeVisible()
  await expect(root.getByRole('list', { name: 'Artifact 審閱' })).toHaveCount(0)
  await expect(root.getByRole('button', { name: '開啟 Artifact Server 設定' })).toBeVisible()
  // 總覽本身照常：其他區塊還在
  await expect(root.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(root.getByRole('region', { name: '任務' })).toBeVisible()
  await expect(root.getByRole('region', { name: '狀態' })).toBeVisible()

  // 服務恢復後按重新整理就回到正常清單
  scenario = 'ok'
  await root.getByRole('button', { name: '重新整理' }).click()
  await expect(root.getByRole('list', { name: 'Artifact 審閱' }).getByRole('button')).toHaveCount(3)
})
