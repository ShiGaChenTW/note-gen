// Fork（almanac ALMNC-120.9）：專案資料夾的筆記清單上方有「進行中 · 有提案 · 已封存」篩選分頁，依 frontmatter 分類。
import { expect, test } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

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

test('專案資料夾：分頁數字與切換', async ({ page }) => {
  mock.writeVaultFile('40 專案/電子紙.md', '---\nid: N-20261101-090000-PF01\ntype: project\ntitle: 電子紙\n---\n# 電子紙\n')
  mock.writeVaultFile('40 專案/搬家.md', '---\nid: N-20261101-090000-PF02\ntype: project\ntitle: 搬家\nstatus: valid\n---\n# 搬家\n')
  mock.writeVaultFile('40 專案/讀書會.md', '---\nid: N-20261101-090000-PF03\ntype: project\ntitle: 讀書會\nstatus: archived\n---\n# 讀書會\n')

  await page.goto('/core/main')
  await waitForMainBoot(page)
  const tree = page.getByRole('tree', { name: '筆記庫檔案' })
  const expand = page.getByRole('button', { name: '展開我的筆記', exact: true })
  await expect(tree.or(expand)).toBeVisible()
  if (await expand.isVisible()) await expand.click()
  await tree.getByRole('treeitem', { name: /40 專案/ }).click()

  const noteList = page.getByRole('complementary', { name: '「40 專案」的筆記清單' })
  const filter = noteList.getByRole('group', { name: '篩選專案' })
  await expect(filter.getByRole('button')).toHaveText(['進行中2', '有提案0', '已封存1'])
  await expect(noteList.getByRole('listitem')).toHaveCount(2)
  await expect(noteList.getByRole('button', { name: /讀書會/ })).toBeHidden()

  await filter.getByRole('button', { name: /已封存/ }).click()
  await expect(noteList.getByRole('listitem')).toHaveCount(1)
  await expect(noteList.getByRole('button', { name: /讀書會/ })).toBeVisible()

  await filter.getByRole('button', { name: /有提案/ }).click()
  await expect(noteList.getByText('沒有待審提案的專案')).toBeVisible()
})
