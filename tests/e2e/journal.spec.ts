// Fork（almanac ALMNC-119.3）：日誌頁。左側月曆與日誌清單（新→舊、有日誌的日子標出），點日期在既有編輯器打開那天的日誌，
// 沒有的日子可以新增（照每日筆記建立流程），在日誌頁改的內容和從檔案樹打開同一則看到的一致、不互相覆蓋。
// - 瀏覽器端時鐘固定在 2026-11-18（週三）10:00；日誌用預設資料夾與檔名格式（src/lib/daily/format.ts）。
// - fsWatch：App 自己寫的新日誌要靠檔案監看事件進筆記庫索引，清單才會出現。
import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

let mock: TauriMockController
let pageErrors: Error[] = []

const NOW = new Date(2026, 10, 18, 10, 0, 0)
const DAILY = '20 Journal/21 Daily'
const path = (key: string) => `${DAILY}/${key}.md`

test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', error => { pageErrors.push(error) })
  mock = await setupTauriMock(page, { fsWatch: true })
  const offset = NOW.getTime() - Date.now()
  await page.addInitScript((ms: number) => {
    window.localStorage.setItem('__e2e_clock_offset_ms', String(ms))
  }, offset)
  mock.writeVaultFile(path('20261118'), '# 2026-11-18\n\n週三的紀錄。\n')
  mock.writeVaultFile(path('20261116'), '# 2026-11-16\n\n- [x] 回覆 V3 同步\n- [ ] 審查 PR\n\n週一的紀錄。\n')
  mock.writeVaultFile(path('20261110'), '# 2026-11-10\n\n上週二的紀錄。\n')
  mock.writeVaultFile('30 筆記/卡片盒方法.md', '# 卡片盒方法\n\n一張卡片一個想法。\n')
  await page.goto('/core/main')
  await waitForMainBoot(page)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toHaveLength(0)
})

async function openJournal(page: Page) {
  await page.getByRole('navigation', { name: '主要導覽' }).getByRole('button', { name: '日誌' }).click()
  const journal = page.getByRole('region', { name: '日誌', exact: true })
  await expect(journal.getByRole('heading', { level: 1, name: '日誌' })).toBeVisible()
  return journal
}

/** 在編輯器內文最後面打字。開檔時編輯器會自己對焦（游標在開頭），先等它落定，再跳到文件尾端。 */
async function typeAtEnd(page: Page, anchor: string, text: string) {
  await page.getByText(anchor, { exact: true }).click()
  await page.waitForTimeout(500)
  await page.getByText(anchor, { exact: true }).click()
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End')
  await page.keyboard.type(text)
}

async function openFromTree(page: Page, folders: string[], name: string) {
  const tree = page.getByRole('tree', { name: '工作區檔案' })
  const expand = page.getByRole('button', { name: '展開我的筆記', exact: true })
  await expect(tree.or(expand)).toBeVisible()
  if (await expand.isVisible()) await expand.click()
  for (const folder of folders) {
    const item = tree.getByRole('treeitem', { name: folder, exact: true })
    if ((await item.getAttribute('aria-expanded')) === 'false') await item.click()
  }
  await tree.getByRole('treeitem', { name: new RegExp(`^${name}`) }).dblclick()
  await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue(name)
}

test('日誌清單新→舊、月曆標出有日誌的日子，旁邊的編輯器照常可用', async ({ page }) => {
  const journal = await openJournal(page)
  const rows = journal.getByRole('list', { name: '日誌清單' }).getByRole('button')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(0)).toContainText('11月18日 · 週三')
  await expect(rows.nth(0)).toContainText('今天')
  await expect(rows.nth(0)).toHaveAttribute('aria-current', 'true')
  await expect(rows.nth(1)).toContainText('11月16日 · 週一')
  await expect(rows.nth(1)).toContainText('回覆 V3 同步；審查 PR')
  await expect(rows.nth(1)).toContainText('待辦 1/2')
  await expect(rows.nth(2)).toContainText('11月10日 · 週二')

  const calendar = journal.getByRole('group', { name: '日誌月曆' })
  await expect(calendar.getByRole('button', { name: '2026年11月' })).toBeVisible()
  for (const day of ['11月18日 週三', '11月16日 週一', '11月10日 週二']) {
    await expect(calendar.getByRole('button', { name: `${day}，有日誌`, exact: true })).toBeVisible()
  }
  await expect(calendar.getByRole('button', { name: '11月17日 週二', exact: true })).toBeVisible()

  // 日誌頁不蓋住編輯器：今天的日誌開在旁邊
  await expect(page.getByText('週三的紀錄。')).toBeVisible()
})

test('點清單或月曆的日期，在編輯區打開那天的日誌，日誌頁留著', async ({ page }) => {
  const journal = await openJournal(page)
  await journal.getByRole('list', { name: '日誌清單' }).getByRole('button', { name: /^11月16日 · 週一/ }).click()
  await expect(page.getByText('週一的紀錄。')).toBeVisible()
  await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue('20261116')
  await expect(journal.getByRole('button', { name: /^11月16日 · 週一/ })).toHaveAttribute('aria-current', 'true')

  await journal.getByRole('group', { name: '日誌月曆' }).getByRole('button', { name: '11月10日 週二，有日誌' }).click()
  await expect(page.getByText('上週二的紀錄。')).toBeVisible()
  await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue('20261110')
  await expect(journal).toBeVisible()
})

test('沒有日誌的日子：先問，按「新增這天的日誌」照建立流程建檔並打開，清單與月曆跟著更新', async ({ page }) => {
  const journal = await openJournal(page)
  const calendar = journal.getByRole('group', { name: '日誌月曆' })
  await calendar.getByRole('button', { name: '11月17日 週二', exact: true }).click()
  await expect(journal.getByText('11月17日 · 週二 還沒有日誌')).toBeVisible()
  expect(mock.fileExists(path('20261117'))).toBe(false)

  await journal.getByRole('button', { name: '新增這天的日誌' }).click()
  await expect.poll(() => mock.fileExists(path('20261117'))).toBe(true)
  await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue('20261117')
  await expect(journal.getByText('11月17日 · 週二 還沒有日誌')).toBeHidden()
  const row = journal.getByRole('list', { name: '日誌清單' }).getByRole('button', { name: /^11月17日 · 週二/ })
  await expect(row).toHaveAttribute('aria-current', 'true')
  await expect(calendar.getByRole('button', { name: '11月17日 週二，有日誌', exact: true })).toBeVisible()
})

test('在日誌頁改的內容和從檔案樹打開同一則一致，兩邊的修改不互相覆蓋', async ({ page }) => {
  const journal = await openJournal(page)
  await journal.getByRole('list', { name: '日誌清單' }).getByRole('button', { name: /^11月16日 · 週一/ }).click()
  await typeAtEnd(page, '週一的紀錄。', '日誌頁補一句。')
  await expect.poll(() => mock.readVaultFile(path('20261116')), { timeout: 15_000 }).toContain('週一的紀錄。日誌頁補一句。')

  // 從檔案樹開別的筆記：回到編輯器，日誌頁收起
  await openFromTree(page, ['30 筆記'], '卡片盒方法')
  await expect(journal).toBeHidden()

  // 從檔案樹打開同一則：看到日誌頁改的內容，接著改
  await openFromTree(page, ['20 Journal', '21 Daily'], '20261116')
  await expect(page.getByText('週一的紀錄。日誌頁補一句。')).toBeVisible()
  await typeAtEnd(page, '週一的紀錄。日誌頁補一句。', '檔案樹再一句。')
  await expect.poll(() => mock.readVaultFile(path('20261116')), { timeout: 15_000 }).toContain('日誌頁補一句。檔案樹再一句。')

  // 回日誌頁打開同一天：兩邊的修改都在，檔案也沒被舊內容蓋回去
  const reopened = await openJournal(page)
  await reopened.getByRole('group', { name: '日誌月曆' }).getByRole('button', { name: '11月18日 週三，有日誌' }).click()
  await expect(page.getByText('週三的紀錄。')).toBeVisible()
  await reopened.getByRole('list', { name: '日誌清單' }).getByRole('button', { name: /^11月16日 · 週一/ }).click()
  await expect(page.getByText('週一的紀錄。日誌頁補一句。檔案樹再一句。')).toBeVisible()
  const saved = mock.readVaultFile(path('20261116'))
  expect(saved).toContain('週一的紀錄。日誌頁補一句。檔案樹再一句。')
  expect(saved).toContain('- [x] 回覆 V3 同步')
})
