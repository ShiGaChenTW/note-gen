import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

// ALMNC-104.4：V3 側欄兩種樣式（精簡單欄、圖示列＋面板）的流程 E2E。
// 每種樣式都走一遍：導覽、搜尋、新增選單、夥伴、開檔、最近刪除、設定與收合；
// 另一支測試從設定切換樣式，確認立即生效、重新載入後保留。

const STYLES = [
  { style: 'compact', label: '精簡單欄' },
  { style: 'rail', label: '圖示列＋面板' },
] as const

let mock: TauriMockController
let pageErrors: Error[] = []

test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', error => {
    pageErrors.push(error)
  })
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toHaveLength(0)
})

const mainNav = (page: Page) => page.getByRole('navigation', { name: '主要導覽' })
// 側欄頂端的「新增」：右側 AI 對話輸入框也有同名按鈕，側欄在 DOM 順序上排第一（同 v3-flows.spec.ts）。
const sidebarAdd = (page: Page) => page.getByRole('button', { name: '新增', exact: true }).first()

/** 目前是哪種樣式：圖示列的導覽按鈕有名稱提示（title），精簡單欄的導覽列直接顯示文字。 */
async function expectStyle(page: Page, style: 'compact' | 'rail') {
  const today = mainNav(page).getByRole('button', { name: '今天', exact: true })
  if (style === 'rail') {
    await expect(today).toHaveAttribute('title', '今天')
    await expect(page.getByRole('heading', { name: '我的筆記' })).toBeVisible()
  } else {
    await expect(today).not.toHaveAttribute('title')
    await expect(today).toContainText('今天')
  }
}

/** 左側欄寬度＝左欄與中間之間分隔線的位置。 */
async function leftWidth(page: Page) {
  return Math.round((await page.getByRole('separator').first().boundingBox())!.x)
}

async function openSettings(page: Page) {
  await page.getByRole('button', { name: '設定', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '設定', exact: true })
  await expect(dialog).toBeVisible()
  return dialog
}

async function closeDialog(page: Page) {
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: '設定', exact: true })).toBeHidden()
}

for (const { style, label } of STYLES) {
  test(`${label}：導覽、搜尋、新增、夥伴、開檔、最近刪除、設定與收合`, async ({ page }) => {
    mock = await setupTauriMock(page)
    mock.writeVaultFile('側欄流程筆記.md', '# 側欄流程筆記\n\n從側欄打開的筆記。\n')
    await page.addInitScript((value) => localStorage.setItem('almanac:sidebar-style', value), style)
    await page.goto('/core/main')
    await waitForMainBoot(page)
    await expectStyle(page, style)

    // 導覽：工作台、整理、回到今天
    await mainNav(page).getByRole('button', { name: /^工作台/ }).click()
    await expect(page.getByRole('region', { name: '工作台' })).toBeVisible()
    await mainNav(page).getByRole('button', { name: '整理', exact: true }).click()
    await expect(page.getByRole('tablist', { name: '整理頁面' })).toBeVisible()
    await mainNav(page).getByRole('button', { name: '今天', exact: true }).click()
    await expect(mainNav(page).getByRole('button', { name: '今天', exact: true })).toHaveAttribute('aria-current', 'page')

    // 搜尋：開啟命令面板
    await page.getByRole('button', { name: '搜尋或下指令' }).click()
    await expect(page.getByRole('dialog').getByRole('combobox')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog').getByRole('combobox')).toBeHidden()

    // 新增選單
    await sidebarAdd(page).click()
    for (const item of ['新增資料源', '新增對話', '新增畫布']) {
      await expect(page.getByRole('menuitem', { name: new RegExp(item) })).toBeVisible()
    }
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menuitem', { name: /新增資料源/ })).toBeHidden()

    // 夥伴：字塊有名稱與角色，點了開夥伴設定
    const mia = page.getByRole('button', { name: 'Mia · 指揮官' })
    await expect(mia).toBeVisible()
    await mia.click()
    await expect(page.getByRole('dialog', { name: '設定', exact: true })).toBeVisible()
    await closeDialog(page)

    // 開檔：從檔案樹打開筆記
    const tree = page.getByRole('tree', { name: '工作區檔案' })
    const expand = page.getByRole('button', { name: '展開我的筆記', exact: true })
    await expect(tree.or(expand)).toBeVisible()
    if (await expand.isVisible()) await expand.click()
    await tree.getByRole('treeitem', { name: /側欄流程筆記/ }).dblclick()
    await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue('側欄流程筆記')

    // 最近刪除
    await page.getByRole('button', { name: '最近刪除', exact: true }).click()
    const trashDialog = page.getByRole('dialog', { name: '設定', exact: true })
    await expect(trashDialog.getByRole('tablist', { name: '最近刪除分類' })).toBeVisible()
    await closeDialog(page)

    // 設定
    const settings = await openSettings(page)
    await expect(settings.getByRole('tab', { name: '常規設定', exact: true })).toBeVisible()
    await closeDialog(page)

    // 收合與展開：圖示列和面板一起收起
    await page.getByRole('button', { name: '隱藏左側邊欄' }).click()
    await expect(mainNav(page)).toBeHidden()
    await page.getByRole('button', { name: '顯示左側邊欄' }).first().click()
    await expect(mainNav(page)).toBeVisible()
    await expect(page.getByRole('button', { name: '搜尋或下指令' })).toBeVisible()
  })
}

test('從設定切換側欄樣式：立即生效，重新載入後保留', async ({ page }) => {
  mock = await setupTauriMock(page)
  await page.goto('/core/main')
  await waitForMainBoot(page)
  await expectStyle(page, 'compact')

  const settings = await openSettings(page)
  await settings.getByRole('tab', { name: '常規設定', exact: true }).click()
  const group = settings.getByRole('radiogroup', { name: '側欄樣式' })
  await expect(group.getByRole('radio', { name: '精簡單欄' })).toHaveAttribute('aria-checked', 'true')
  await group.getByRole('radio', { name: '圖示列＋面板' }).click()
  await expect(group.getByRole('radio', { name: '圖示列＋面板' })).toHaveAttribute('aria-checked', 'true')
  // 設定是 modal，開著時背景是 aria-hidden，關掉後才查得到側欄；切換不需要重開 App
  await closeDialog(page)
  await expectStyle(page, 'rail')

  // 圖示列＋面板：整欄 280px（48＋232），不會沿用精簡單欄的寬度
  await expect.poll(() => leftWidth(page)).toBe(280)

  await page.reload()
  await waitForMainBoot(page)
  await expectStyle(page, 'rail')

  const again = await openSettings(page)
  await again.getByRole('tab', { name: '常規設定', exact: true }).click()
  await again.getByRole('radiogroup', { name: '側欄樣式' }).getByRole('radio', { name: '精簡單欄' }).click()
  await closeDialog(page)
  await expectStyle(page, 'compact')
  await expect.poll(() => leftWidth(page)).toBe(240)
})
