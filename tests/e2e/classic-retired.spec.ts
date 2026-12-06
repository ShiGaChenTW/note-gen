// Fork（almanac ALMNC-111.9）：Classic 介面已移除。store.json 存著 classic 的舊使用者開 App 直接進 V3，
// 第一次跳一則「Classic 介面已移除」提示，存的值改寫成 v3；重新載入後不再提示。
import { expect, test } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

const NOTICE = 'Classic 介面已移除，現在一律使用新介面。'

let mock: TauriMockController
let pageErrors: Error[] = []

test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', error => { pageErrors.push(error) })
  mock = await setupTauriMock(page)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toHaveLength(0)
})

test('store.json 存 classic：進 V3、提示一次；重新載入不再提示', async ({ page }) => {
  mock.setStoreKey('almanacUiMode', 'classic')
  await page.goto('/core/main')
  await waitForMainBoot(page)

  // 進 V3：主導覽在、<html data-ui="v3">
  await expect(page.getByRole('navigation', { name: '主要導覽' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-ui', 'v3')

  // 提示出現且只有一則
  await expect(page.getByText(NOTICE)).toBeVisible()
  await expect(page.getByText(NOTICE)).toHaveCount(1)
  await expect.poll(() => mock.getStoreKey('almanacUiMode')).toBe('v3')

  await page.reload()
  await waitForMainBoot(page)
  await expect(page.locator('html')).toHaveAttribute('data-ui', 'v3')
  await page.waitForTimeout(1500)
  await expect(page.getByText(NOTICE)).toHaveCount(0)
})

test('設定裡沒有切換回 Classic 的開關', async ({ page }) => {
  await page.goto('/core/main')
  await waitForMainBoot(page)
  await page.getByRole('button', { name: '設定', exact: true }).click()
  const settings = page.getByRole('dialog', { name: '設定' })
  await settings.getByRole('tab', { name: '一般', exact: true }).click()
  await expect(settings.getByRole('radiogroup', { name: '文件切換樣式' })).toBeVisible()
  await expect(settings.getByRole('switch', { name: '新介面（V3）' })).toHaveCount(0)
  await expect(page.getByText(NOTICE)).toHaveCount(0)
})
