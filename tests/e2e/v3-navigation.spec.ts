import { expect, test, type Locator } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

let mock: TauriMockController
let pageErrors: Error[]

test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', error => pageErrors.push(error))
  mock = await setupTauriMock(page)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors).toEqual([])
})

test('依序開啟六個主導覽頁與夥伴列對話，各頁有內容且互斥', async ({ page }) => {
  mock.writeVaultFile('導覽測試.md', '# 導覽測試\n\n- [ ] 未完成\n- [x] 已完成\n')
  await page.goto('/core/main')
  await waitForMainBoot(page)

  const nav = page.getByRole('navigation', { name: '主要導覽' })
  const navButtons = nav.getByRole('button')
  const entries = ['總覽', '工作台', '行事曆', '日誌', '待辦事項', '知識']
  await expect(navButtons).toHaveCount(entries.length)
  await expect(nav.getByRole('button', { name: '待辦事項 1 項未完成' })).toBeVisible()

  let previous: Locator | undefined
  for (const [index, name] of entries.entries()) {
    const button = navButtons.nth(index)
    await expect(button).toHaveAccessibleName(new RegExp(`^${name}( |$)`))
    await button.click()
    const region = page.getByRole('region', { name, exact: true })
    await expect(region.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(button).toHaveAttribute('aria-current', 'page')
    if (previous) await expect(previous).toBeHidden()
    if (name === '日誌' || name === '待辦事項') await expect(region.getByText('即將推出', { exact: true })).toBeVisible()
    // ALMNC-119.5：知識頁有內容了（領域樹＋MOC）。
    if (name === '知識') await expect(region.getByRole('navigation', { name: '領域清單' })).toBeVisible()
    previous = region
  }

  const companions = page.getByRole('region', { name: '夥伴' })
  const squares = companions.getByRole('list').getByRole('button')
  const lineup = ['對話', 'Mia · 指揮官', 'Leo · 秘書', 'Nora · 研究員']
  await expect(squares).toHaveCount(lineup.length)
  for (const [index, name] of lineup.entries()) {
    await expect(squares.nth(index)).toHaveAccessibleName(name)
  }
  const chat = companions.getByRole('button', { name: '對話', exact: true })
  await chat.click()
  await expect(page.getByRole('region', { name: '對話', exact: true }).getByRole('list', { name: '對話串' })).toBeVisible()
  await expect(chat).toHaveAttribute('aria-current', 'page')
  for (const button of await navButtons.all()) {
    await expect(button).not.toHaveAttribute('aria-current', 'page')
  }
  await expect(page.getByRole('region', { name: '知識', exact: true })).toBeHidden()

  await companions.getByRole('button', { name: '收合夥伴' }).click()
  await expect(squares).toHaveCount(1)
  await expect(chat).toBeVisible()
})

for (const [path, name] of [['/core/today', '總覽'], ['/core/plan', '行事曆'], ['/core/organize', '整理'], ['/core/threads', '對話']]) {
  test(`舊路徑 ${path} 開啟${name}`, async ({ page }) => {
    await page.goto(path)
    await waitForMainBoot(page)
    await expect(page.getByRole('region', { name, exact: true }).getByRole('heading', { level: 1 })).toBeVisible()
  })
}

test('由 store.json 的舊計畫頁還原到行事曆', async ({ page }) => {
  mock.setStoreKey('currentPage', '/core/plan')
  await page.goto('/')
  await waitForMainBoot(page)
  await expect(page.getByRole('region', { name: '行事曆', exact: true }).getByRole('heading', { name: '行事曆' })).toBeVisible()
})
