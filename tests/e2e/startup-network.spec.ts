import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot } from './tauri-mock'

const UPSTREAM_HOSTS = ['analytics.notegen.top', 'download.notegen.top']

async function bootAndRecord(page: Page, pluginPackages: unknown[]) {
  const pageErrors: Error[] = []
  const upstreamRequests: string[] = []
  const invoked: string[] = []
  const observeUrl = (url: URL) => {
    if (UPSTREAM_HOSTS.includes(url.hostname)) upstreamRequests.push(url.href)
  }
  page.on('pageerror', error => pageErrors.push(error))
  await page.route(/^https?:\/\/(analytics|download)\.notegen\.top\b/, route => {
    observeUrl(new URL(route.request().url()))
    return route.abort()
  })
  const mock = await setupTauriMock(page, {
    pluginPackages,
    onInvoke(command) {
      invoked.push(command)
      if (command === 'track_analytics_event' || command.startsWith('plugin:updater|')) {
        upstreamRequests.push(command)
      }
    },
  })
  mock.setHttpHandler(({ url }) => { observeUrl(new URL(url)) })
  await page.goto('/core/main')
  await waitForMainBoot(page)
  return { mock, invoked, upstreamRequests, pageErrors }
}

test('V3 預設啟動及開啟關於頁都不連上游統計或更新服務', async ({ page }) => {
  const { mock, invoked, upstreamRequests, pageErrors } = await bootAndRecord(page, [])
  try {
    // 外掛主機在啟動後非同步初始化；讀完已安裝清單後再等一下，確認沒有接著去抓市集。
    await expect.poll(() => invoked.includes('plugin_list_installed')).toBe(true)
    await page.waitForTimeout(3_000)
    expect(invoked.filter(command => command.startsWith('plugin_fetch_market'))).toEqual([])
    await page.getByRole('button', { name: '設定', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '設定' })
    await dialog.getByRole('tab', { name: '關於', exact: true }).click()
    await expect(dialog.getByRole('link', { name: '原始碼' })).toBeVisible()

    expect(upstreamRequests).toEqual([])
    await expect(dialog.getByText('此版本已停用更新檢查。')).toBeVisible()
    expect(pageErrors).toEqual([])
  } finally {
    mock.dispose()
  }
})

// 對照組：證明上一支的「沒抓市集」不是因為外掛主機根本沒跑到刷新那一步。
test('裝了市集外掛時，啟動只抓市集目錄，不抓下載統計', async ({ page }) => {
  const { mock, invoked, upstreamRequests, pageErrors } = await bootAndRecord(page, [{
    manifest: {
      manifestVersion: 1,
      id: 'com.example.market-demo',
      name: 'Market Demo',
      version: '1.0.0',
      description: 'E2E fixture',
      author: { name: 'E2E' },
      main: 'main.js',
      minAppVersion: '0.1.0',
      apiVersion: '1',
      platforms: ['desktop'],
      permissions: [],
      activationEvents: [],
      contributes: {},
    },
    source: 'marketplace',
    activeVersion: '1.0.0',
    pendingActivation: false,
    installedAt: '2026-01-01T00:00:00.000Z',
    contentHash: 'e2e',
    publisherKeyId: 'e2e',
    verified: true,
  }])
  try {
    await expect.poll(() => invoked.includes('plugin_fetch_market')).toBe(true)
    await page.waitForTimeout(1_000)
    expect(invoked).not.toContain('plugin_fetch_market_statistics')
    expect(upstreamRequests).toEqual([])
    expect(pageErrors).toEqual([])
  } finally {
    mock.dispose()
  }
})
