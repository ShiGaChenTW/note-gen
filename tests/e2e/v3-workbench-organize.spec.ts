// Fork（almanac ALMNC-119.6）：「整理」是工作台的第三個分頁（審核｜資料源｜整理），不再是主導覽或獨立頁。
// 整理分頁的工具重用原整理頁（筆記時間軸、畫布、標籤、設定放側欄時的大綱；提示詞跟原本一樣受 PROMPT_LIBRARY_ENABLED 控制）；
// ⌘K「開啟整理」、舊路由 /core/organize、store 裡的舊頁面值都導到這個分頁；領域在主導覽「知識」頁。
import { expect, test, type Page } from '@playwright/test'
import { openOrganize } from './open-organize'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

let mock: TauriMockController
let pageErrors: Error[]
let missingMessages: string[]

test.beforeEach(async ({ page }) => {
  pageErrors = []
  missingMessages = []
  page.on('pageerror', error => pageErrors.push(error))
  page.on('console', message => { if (/MISSING_MESSAGE/.test(message.text())) missingMessages.push(message.text()) })
  mock = await setupTauriMock(page)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toEqual([])
  expect(missingMessages).toEqual([])
})

const workbench = (page: Page) => page.getByRole('region', { name: '工作台', exact: true })
const workbenchTabs = (page: Page) => workbench(page).getByRole('tablist', { name: '工作台分頁' })
const organizePanel = (page: Page) => workbench(page).getByRole('region', { name: '整理', exact: true })
const organizeTools = (page: Page) => organizePanel(page).getByRole('tablist', { name: '整理頁面' })

async function expectOrganizeTab(page: Page) {
  await expect(workbench(page).getByRole('heading', { level: 1, name: '工作台' })).toBeVisible()
  await expect(workbenchTabs(page).getByRole('tab', { name: /^整理/ })).toHaveAttribute('aria-selected', 'true')
  await expect(organizePanel(page)).toBeVisible()
}

test('工作台分頁依序為審核、資料源、整理；整理不在主導覽', async ({ page }) => {
  await page.goto('/core/main')
  await waitForMainBoot(page)
  await page.getByRole('navigation', { name: '主要導覽' }).getByRole('button', { name: /^工作台/ }).click()

  const tabs = workbenchTabs(page).getByRole('tab')
  await expect(tabs).toHaveCount(3)
  for (const [index, name] of ['審核', '資料源', '整理'].entries()) {
    await expect(tabs.nth(index)).toHaveAccessibleName(new RegExp(`^${name}`))
  }
  await expect(page.getByRole('navigation', { name: '主要導覽' }).getByRole('button', { name: /^整理/ })).toHaveCount(0)

  await tabs.nth(2).click()
  await expectOrganizeTab(page)
  // 切回審核：整理的內容收起
  await tabs.nth(0).click()
  await expect(organizePanel(page)).toBeHidden()
})

test('整理分頁的工具都能用：筆記時間軸、畫布（新增）、標籤、大綱；沒有領域', async ({ page }) => {
  mock.setStoreKey('outlinePlacement', 'sidebar')
  mock.writeVaultFile('整理測試.md', '---\ntags: [專案甲]\n---\n# 整理測試\n\n## 第一節\n\n內文 #專案甲\n')
  await page.goto('/core/main')
  await waitForMainBoot(page)
  await openOrganize(page)
  await expectOrganizeTab(page)

  const tools = organizeTools(page).getByRole('tab')
  await expect(tools).toHaveCount(4)
  for (const [index, name] of ['筆記時間軸', '畫布', '標籤', '大綱'].entries()) {
    await expect(tools.nth(index)).toHaveAccessibleName(name)
  }
  await expect(organizeTools(page).getByRole('tab', { name: '領域' })).toHaveCount(0)

  const panel = organizePanel(page)
  // 標籤：筆記的標籤出現在標籤樹
  await organizeTools(page).getByRole('tab', { name: '標籤', exact: true }).click()
  await expect(panel.getByRole('tree').getByRole('treeitem', { name: /專案甲/ })).toBeVisible({ timeout: 15_000 })

  // 大綱：啟動時自動開了今天的日誌，顯示它的大綱（搜尋框＋標題清單）
  await organizeTools(page).getByRole('tab', { name: '大綱', exact: true }).click()
  await expect(panel.getByRole('textbox', { name: '搜尋標題' })).toBeVisible()

  // 筆記時間軸
  await organizeTools(page).getByRole('tab', { name: '筆記時間軸', exact: true }).click()
  await expect(organizeTools(page).getByRole('tab', { name: '筆記時間軸', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(panel.getByRole('tree')).toHaveCount(0)

  // 畫布：新增空白畫布後開在編輯區（覆蓋層收起）
  await organizeTools(page).getByRole('tab', { name: '畫布', exact: true }).click()
  await panel.getByRole('button', { name: '新增畫布', exact: true }).first().click()
  await page.getByRole('menuitem', { name: '空白畫布', exact: true }).click()
  await expect(page.getByRole('toolbar', { name: '畫布工具', exact: true })).toBeVisible({ timeout: 15_000 })
  await expect(workbench(page)).toBeHidden()
  await expect.poll(() => mock.querySql<{ id: string }>('select id from canvases').length).toBe(1)

  // 再從 ⌘K 回來：停在上次的工具（畫布），清單裡有剛建的畫布
  await openOrganize(page)
  await expectOrganizeTab(page)
  await expect(organizeTools(page).getByRole('tab', { name: '畫布', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(panel.getByText('空白畫布').first()).toBeVisible()
})

test('⌘K「開啟整理」打開工作台的整理分頁', async ({ page }) => {
  await page.goto('/core/main')
  await waitForMainBoot(page)
  await openOrganize(page)
  await expectOrganizeTab(page)
})

test('舊路徑 /core/organize 打開工作台的整理分頁', async ({ page }) => {
  await page.goto('/core/organize')
  await waitForMainBoot(page)
  await expectOrganizeTab(page)
})

test('由 store.json 的舊整理頁還原到工作台的整理分頁', async ({ page }) => {
  mock.setStoreKey('currentPage', '/core/organize')
  await page.goto('/')
  await waitForMainBoot(page)
  await expectOrganizeTab(page)
})
