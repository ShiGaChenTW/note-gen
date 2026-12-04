// Fork（almanac ALMNC-122.6）：V3 單一指令清單——⌘1～⌘7 切頁、⌘/ 快捷鍵一覽、⌘K 在編輯器裡的規則、
// ⌘⇧N 新增資料源、⌘K 面板的鍵位提示來自清單。
import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

let mock: TauriMockController
let pageErrors: Error[] = []

async function openNote(page: Page, name: string) {
  const tree = page.getByRole('tree', { name: '筆記庫檔案' })
  const expand = page.getByRole('button', { name: '展開我的筆記', exact: true })
  await expect(tree.or(expand)).toBeVisible()
  if (await expand.isVisible()) await expand.click()
  const folder = tree.getByRole('treeitem', { name: '知識', exact: true })
  if ((await folder.getAttribute('aria-expanded')) === 'false') await folder.click()
  await tree.getByRole('treeitem', { name: new RegExp(`^${name}`) }).dblclick()
  await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue(name)
}

test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', error => { pageErrors.push(error) })
  mock = await setupTauriMock(page)
  mock.writeVaultFile('知識/原子習慣.md', '# 原子習慣\n\n每天進步一點點。\n')
  await page.goto('/core/main')
  await waitForMainBoot(page)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toHaveLength(0)
})

test('⌘1～⌘7 依側欄順序切頁，⌘0 在全頁畫面與編輯器之間切換', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+2')
  await expect(page.getByTestId('workbench-tabs')).toBeVisible()
  await page.keyboard.press('ControlOrMeta+1')
  await expect(page.getByTestId('overview')).toBeVisible()
  await expect(page.getByTestId('workbench-tabs')).toBeHidden()
  await page.keyboard.press('ControlOrMeta+7')
  await expect(page.getByTestId('note-list-close')).toBeVisible()

  await openNote(page, '原子習慣')
  await page.keyboard.press('ControlOrMeta+1')
  await expect(page.getByTestId('overview')).toBeVisible()
  await page.keyboard.press('ControlOrMeta+0')
  await expect(page.getByTestId('overview')).toBeHidden()
  await page.keyboard.press('ControlOrMeta+0')
  await expect(page.getByTestId('overview')).toBeVisible()
})

test('⌘/ 打開快捷鍵一覽，依範圍分組；再按一次關閉', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+Slash')
  const overview = page.getByRole('dialog', { name: '快捷鍵一覽' })
  await expect(overview).toBeVisible()
  for (const group of ['全域（App 不在前景也有效）', '導覽', '指令與建立', '書背（開兩欄以上）', '工作台（單鍵，設定開啟時）', '編輯器']) {
    await expect(overview.getByRole('region', { name: group })).toBeVisible()
  }
  await expect(overview.getByRole('region', { name: '導覽' }).getByText('全部筆記', { exact: true })).toBeVisible()
  await expect(overview.getByRole('region', { name: '書背（開兩欄以上）' }).getByText('新增窗格')).toBeVisible()
  await page.keyboard.press('ControlOrMeta+Slash')
  await expect(overview).toBeHidden()
})

test('⌘K：編輯器裡沒選取時開指令面板，有選取時讓給插入連結', async ({ page }) => {
  await openNote(page, '原子習慣')
  await page.getByText('每天進步一點點。').click()
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog', { name: '命令面板' })
  await expect(palette).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(palette).toBeHidden()

  await page.getByText('每天進步一點點。').dblclick()
  await expect.poll(() => page.evaluate(() => document.getSelection()?.toString().length ?? 0)).toBeGreaterThan(0)
  await page.keyboard.press('ControlOrMeta+k')
  await page.waitForTimeout(300)
  await expect(palette).toBeHidden()
})

test('⌘⇧N 打開新增資料源；⌘K 面板的鍵位提示來自指令清單', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+Shift+KeyN')
  const dialog = page.getByRole('dialog', { name: '新增資料源' })
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()

  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog', { name: '命令面板' })
  await palette.getByRole('combobox').fill('工作台')
  const option = palette.getByRole('option', { name: /前往工作台/ })
  await expect(option).toBeVisible()
  await expect(option).toContainText('2')
  await option.click()
  await expect(page.getByTestId('workbench-tabs')).toBeVisible()
})
