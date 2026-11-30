import { expect, test } from '@playwright/test'
import { setupTauriMock, waitForMainBoot } from './tauri-mock'

test('V3 預設啟動及開啟關於頁都不連上游統計或更新服務', async ({ page }) => {
  const pageErrors: Error[] = []
  const upstreamRequests: string[] = []
  const observeUrl = (url: URL) => {
    if (['analytics.notegen.top', 'download.notegen.top'].includes(url.hostname)) {
      upstreamRequests.push(url.href)
    }
  }
  page.on('pageerror', error => pageErrors.push(error))
  await page.route(/^https?:\/\/(analytics|download)\.notegen\.top\b/, route => {
    observeUrl(new URL(route.request().url()))
    return route.abort()
  })

  const invoked: string[] = []

  const mock = await setupTauriMock(page, {
    onInvoke(command) {
      invoked.push(command)
      if (command === 'track_analytics_event' || command.startsWith('plugin:updater|')) {
        upstreamRequests.push(command)
      }
    },
  })
  try {
    mock.setHttpHandler(({ url }) => { observeUrl(new URL(url)) })
    await page.goto('/core/main')
    await waitForMainBoot(page)
    // 外掛主機在啟動後非同步初始化，等它讀完已安裝清單再檢查有沒有去抓市集。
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
