// Fork（almanac ALMNC-111.1）：V3 指令面板的「搜尋內文」（取代 classic 側欄搜尋，Classic #1）。
// 1. ⌘K 輸入只出現在內文的關鍵字 → 最後一組「在內文中搜尋「…」」→ 內文結果列出標題、資料夾與命中片段（關鍵字以 <mark> 高亮）→ 選了打開那份筆記。
// 2. 側欄搜尋圖示打開面板 → 選「搜尋筆記內文」指令 → 直接進搜尋內文模式（空輸入框）→ 空輸入框按 ⌫ 回到一般模式。
// 3. 編輯器外按 ⌘F（同外掛 app.openSearch 走的「聚焦側欄搜尋」請求）→ 面板直接進搜尋內文模式。
import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

let mock: TauriMockController
let pageErrors: Error[] = []

const KEYWORD = '蝴蝶效應'

async function openPalette(page: Page) {
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog', { name: '命令面板' })
  await expect(palette).toBeVisible()
  return palette
}

test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', error => { pageErrors.push(error) })
  mock = await setupTauriMock(page)
  mock.writeVaultFile('知識/原子習慣.md', `# 原子習慣\n\n每天進步一點點。\n\n小習慣累積起來就是${KEYWORD}，${KEYWORD}讓一年後差很多。\n`)
  mock.writeVaultFile('日誌/週記.md', `# 週記\n\n這週讀到${KEYWORD}這個詞。\n`)
  mock.writeVaultFile('知識/番茄鐘.md', '# 番茄鐘\n\n25 分鐘專注，5 分鐘休息。\n')
  await page.goto('/core/main')
  await waitForMainBoot(page)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toHaveLength(0)
})

test('⌘K 輸入內文關鍵字，選「在內文中搜尋」列出命中片段，選結果打開筆記', async ({ page }) => {
  const palette = await openPalette(page)
  const input = palette.getByRole('combobox')
  await input.fill(KEYWORD)
  // 標題比對找不到（關鍵字只在內文）：明說「沒有標題符合」，同一組的下一步是在內文中搜尋
  await expect(palette.getByRole('group', { name: '筆記' })).toBeHidden()
  const enter = palette.getByRole('group', { name: `沒有標題符合「${KEYWORD}」` }).getByRole('option', { name: `在內文中搜尋「${KEYWORD}」` })
  await expect(enter).toBeVisible()
  await enter.click()

  // 進入搜尋內文模式：輸入框保留關鍵字，清單換成內文結果
  await expect(palette).toBeVisible()
  await expect(input).toHaveValue(KEYWORD)
  await expect(input).toHaveAttribute('placeholder', '搜尋筆記內文…（按 ⌫ 返回）')
  const exact = palette.getByRole('group', { name: /^內文符合/ })
  await expect(exact).toBeVisible({ timeout: 10_000 })
  const options = exact.getByRole('option')
  await expect(options).toHaveCount(2)
  // 命中兩次的排第一
  const first = options.first()
  await expect(first).toContainText('原子習慣')
  await expect(first).toContainText('知識')
  await expect(first.locator('[data-fulltext-snippet]')).toContainText('小習慣累積起來就是')
  await expect(first.locator('mark').first()).toHaveText(KEYWORD)
  await expect(options.nth(1)).toContainText('週記')
  await expect(exact.getByRole('option', { name: /番茄鐘/ })).toHaveCount(0)

  await first.click()
  await expect(palette).toBeHidden()
  await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue('原子習慣')
})

test('側欄搜尋圖示 → 「搜尋筆記內文」指令直接進搜尋內文；空輸入框按 ⌫ 回到一般模式', async ({ page }) => {
  await page.getByRole('button', { name: '搜尋或下指令', exact: true }).click()
  const palette = page.getByRole('dialog', { name: '命令面板' })
  await expect(palette).toBeVisible()
  const input = palette.getByRole('combobox')
  // 有查詢時「在內文中搜尋」就是內文入口；「搜尋筆記內文」指令在「>」只列指令時找得到
  await input.fill('>搜尋筆記內文')
  await palette.getByRole('option', { name: /^搜尋筆記內文/ }).click()

  await expect(palette).toBeVisible()
  await expect(input).toHaveValue('')
  await expect(input).toHaveAttribute('placeholder', '搜尋筆記內文…（按 ⌫ 返回）')
  await expect(palette.getByText('輸入關鍵字，搜尋所有筆記的內文')).toBeVisible()

  await input.fill('週')
  await expect(palette.getByRole('group', { name: /^內文符合/ }).getByRole('option', { name: /週記/ })).toBeVisible({ timeout: 10_000 })
  await input.fill('找不到的字串xyz')
  // 找不到時不是死路：同一組裡有「回一般搜尋」（交給夥伴視有沒有啟用的夥伴而定）
  const noMatch = palette.getByRole('group', { name: '筆記內文裡找不到「找不到的字串xyz」' })
  await expect(noMatch.getByRole('option', { name: '回一般搜尋「找不到的字串xyz」' })).toBeVisible({ timeout: 10_000 })

  await input.fill('')
  await input.press('Backspace')
  await expect(input).toHaveAttribute('placeholder', '搜尋筆記或下指令…')
  // 空查詢只列 V3 主頁（「前往」一組）
  await expect(palette.getByRole('group', { name: '前往' })).toBeVisible()
})

test('編輯器外按 ⌘F（聚焦側欄搜尋的請求）在 V3 打開搜尋內文', async ({ page }) => {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('ControlOrMeta+f')
  const palette = page.getByRole('dialog', { name: '命令面板' })
  await expect(palette).toBeVisible()
  const input = palette.getByRole('combobox')
  await expect(input).toHaveAttribute('placeholder', '搜尋筆記內文…（按 ⌫ 返回）')
  await input.fill(KEYWORD)
  await expect(palette.getByRole('group', { name: /^內文符合/ }).getByRole('option')).toHaveCount(2, { timeout: 10_000 })
})
