// Fork（almanac ALMNC-111.6）：V3 開第一個瀏覽器分頁。原本只有在已開的瀏覽器分頁裡點連結開新視窗時才會建分頁，
// 現在 ⌘K「新增瀏覽器分頁」與側欄「＋」選單都能開。啟動時沒有任何瀏覽器分頁（store 的 openTabs 是空的），
// mock 不會真的開 webview（browser_* 指令只記下，見 browser-webview.spec.ts），這裡只驗分頁開出來、顯示瀏覽器起始頁、
// 寫回 openTabs；開出來之後再開一次，會多一個分頁（不是切回原本那個）。
import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

let mock: TauriMockController
let pageErrors: Error[] = []

type StoredTab = { id: string, kind?: string, path: string }

const browserTabs = () => (mock.getStoreKey<StoredTab[]>('openTabs') ?? []).filter(tab => tab.kind === 'browser')
// 疊卡樣式下後面的分頁仍在 DOM 裡，只看畫面上看得到的那一個
const startPage = (page: Page) => page.getByRole('heading', { name: '開始瀏覽' }).filter({ visible: true })

async function runPaletteCommand(page: Page, title: string) {
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog').filter({ has: page.getByRole('combobox') })
  await palette.getByRole('combobox').fill(title)
  await palette.getByRole('option', { name: new RegExp(`^${title}`) }).click()
  await expect(palette).toBeHidden()
}

test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', error => { pageErrors.push(error) })
  mock = await setupTauriMock(page)
  mock.setStoreKey('openTabs', [])
  await page.setViewportSize({ width: 1400, height: 860 })
  await page.goto('/core/main')
  await waitForMainBoot(page)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toHaveLength(0)
})

test('從 ⌘K 開出第一個瀏覽器分頁，顯示起始頁並寫回已開分頁；再執行一次多開一個', async ({ page }) => {
  await expect(startPage(page)).toHaveCount(0)
  expect(browserTabs()).toHaveLength(0)

  await runPaletteCommand(page, '新增瀏覽器分頁')

  // 全頁畫面（總覽等）收起，編輯區顯示瀏覽器起始頁
  await expect(startPage(page)).toBeVisible()
  await expect(page.getByRole('textbox', { name: '搜尋網頁或輸入網址…' }).filter({ visible: true }).first()).toBeVisible()
  await expect.poll(() => browserTabs().length, { timeout: 5000 }).toBe(1)
  expect(browserTabs()[0].path).toMatch(/^browser:\/\/browser-/)

  await runPaletteCommand(page, '新增瀏覽器分頁')
  await expect.poll(() => browserTabs().length, { timeout: 5000 }).toBe(2)
  await expect(startPage(page)).toHaveCount(1)
})

test('側欄「＋」選單的「新增瀏覽器分頁」也能開出第一個瀏覽器分頁', async ({ page }) => {
  await page.getByTestId('sidebar-quick').click()
  await page.getByRole('menuitem', { name: '新增瀏覽器分頁' }).click()

  await expect(startPage(page)).toBeVisible()
  await expect.poll(() => browserTabs().length, { timeout: 5000 }).toBe(1)
})
