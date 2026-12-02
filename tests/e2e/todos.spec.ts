// Fork（almanac ALMNC-119.4）：待辦事項頁。分組順序與未完成數＝側欄徽章 → 勾選完成寫回檔案且徽章減 1 →
// 改日期寫回 📅（⏰ 時間照舊、沒日期的也能排）→ 顯示已完成切換 → 搜尋 → 點任務開所在筆記。
// 時間固定在「今天 10:00」（同總覽 E2E）；任務都放在一般筆記（不是日誌），日期用相對今天的日子。
import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

let mock: TauriMockController
let pageErrors: Error[] = []

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

const NOW = (() => {
  const real = new Date()
  return new Date(real.getFullYear(), real.getMonth(), real.getDate(), 10, 0, 0)
})()
const TODAY = dateKey(NOW)
const YESTERDAY = dateKey(addDays(NOW, -1))
const TOMORROW = dateKey(addDays(NOW, 1))
const IN_THREE = dateKey(addDays(NOW, 3))
const IN_TWENTY = dateKey(addDays(NOW, 20))
const LAST_WEEK = dateKey(addDays(NOW, -6))

const NOTE_PATH = '專案/待辦測試.md'
const OTHER_PATH = '專案/報價單改版.md'

const OVERDUE = '整理上週發票'
const OVERDUE_OLD = '回覆舊客戶的信'
const TODAY_TIMED = '回覆設計組的報價'
const THREE_DAYS = '準備週報素材'
const LATER = '規劃明年預算'
const NO_DATE = '買咖啡豆'
const DONE = '寄出合約'
const OTHER_NOTE_TASK = '寄出新版報價'

function noteContent(): string {
  return [
    '# 待辦測試',
    '',
    `- [ ] ${OVERDUE} 📅 ${YESTERDAY}`,
    `- [ ] ${OVERDUE_OLD} 📅 ${LAST_WEEK}`,
    `- [ ] ${TODAY_TIMED} 📅 ${TODAY} ⏰ 15:00`,
    `- [ ] ${THREE_DAYS} 📅 ${IN_THREE}`,
    `- [ ] ${LATER} 📅 ${IN_TWENTY}`,
    `- [ ] ${NO_DATE}`,
    `- [x] ${DONE} 📅 ${LAST_WEEK} ✅ ${YESTERDAY}`,
    '',
  ].join('\n')
}

// 7 件未完成以外再加另一篇筆記的 1 件：未完成共 7 件（逾期 2）
const OPEN_COUNT = 7

/** 瀏覽器端的 Date 固定偏移到今天 10:00（tauri-mock 的 Date 每次呼叫都讀這個值）。 */
async function pinClockAtTen(page: Page) {
  const offset = NOW.getTime() - Date.now()
  await page.addInitScript((ms: number) => {
    window.localStorage.setItem('__e2e_clock_offset_ms', String(ms))
  }, offset)
}

async function prepare(page: Page) {
  mock = await setupTauriMock(page, { fsWatch: true })
  await pinClockAtTen(page)
  mock.setStoreKey('userName', 'Scott')
  mock.writeVaultFile(NOTE_PATH, noteContent())
  mock.writeVaultFile(OTHER_PATH, `# 報價單改版\n\n- [ ] ${OTHER_NOTE_TASK} 📅 ${TOMORROW}\n`)
  await page.goto('/core/main')
  await waitForMainBoot(page)
}

function nav(page: Page) {
  return page.getByRole('navigation', { name: '主要導覽' })
}

/** 從側欄打開待辦事項頁；徽章數字等索引建好才會是 OPEN_COUNT。 */
async function openTodos(page: Page, count = OPEN_COUNT) {
  const entry = nav(page).getByRole('button', { name: `待辦事項 ${count} 項未完成`, exact: true })
  await expect(entry).toBeVisible()
  await entry.click()
  const region = page.getByRole('region', { name: '待辦事項', exact: true })
  await expect(region.getByRole('heading', { level: 1 })).toBeVisible()
  return region
}

test.beforeEach(({ page }) => {
  pageErrors = []
  page.on('pageerror', error => {
    pageErrors.push(error)
  })
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toHaveLength(0)
})

test('分組依序是逾期、今天、7 天內、之後、沒有日期；未完成數＝側欄徽章，已完成預設不列', async ({ page }) => {
  await prepare(page)
  const region = await openTodos(page)

  await expect(region.getByRole('heading', { level: 2 })).toHaveText(['逾期', '今天', '7 天內', '之後', '沒有日期'])
  await expect(region.getByText(`${OPEN_COUNT} 項未完成，其中 2 項逾期`, { exact: true })).toBeVisible()

  // 各組內容與順序：逾期最舊的在前；7 天內明天在前
  await expect(region.getByRole('list', { name: '逾期' }).getByRole('listitem')).toHaveCount(2)
  await expect(region.getByRole('list', { name: '逾期' }).getByRole('button', { name: /^開啟「/ })).toHaveText([
    new RegExp(`^${OVERDUE_OLD}`), new RegExp(`^${OVERDUE}`),
  ])
  await expect(region.getByRole('list', { name: '今天' })).toContainText(TODAY_TIMED)
  await expect(region.getByRole('list', { name: '7 天內' }).getByRole('button', { name: /^開啟「/ })).toHaveText([
    new RegExp(`^${OTHER_NOTE_TASK}`), new RegExp(`^${THREE_DAYS}`),
  ])
  await expect(region.getByRole('list', { name: '之後' })).toContainText(LATER)
  await expect(region.getByRole('list', { name: '沒有日期' })).toContainText(NO_DATE)
  await expect(region.getByText(DONE, { exact: true })).toHaveCount(0)
})

test('勾選完成：寫回原筆記（✅ 完成日）、任務從清單移除、徽章與副標都減 1', async ({ page }) => {
  await prepare(page)
  const region = await openTodos(page)

  await region.getByRole('checkbox', { name: `完成「${THREE_DAYS}」` }).click()

  await expect(nav(page).getByRole('button', { name: `待辦事項 ${OPEN_COUNT - 1} 項未完成`, exact: true })).toBeVisible()
  await expect(region.getByText(`${OPEN_COUNT - 1} 項未完成，其中 2 項逾期`, { exact: true })).toBeVisible()
  await expect(region.getByRole('checkbox', { name: `完成「${THREE_DAYS}」` })).toHaveCount(0)
  await expect.poll(() => mock.readVaultFile(NOTE_PATH)).toMatch(new RegExp(`^- \\[x\\] ${THREE_DAYS} .*✅ ${TODAY}`, 'm'))
  // 其他任務原封不動
  expect(mock.readVaultFile(NOTE_PATH)).toContain(`- [ ] ${OVERDUE} 📅 ${YESTERDAY}`)

  // 顯示已完成時，剛勾掉的在「已完成」組，取消勾選又回到未完成
  await region.getByRole('switch', { name: '顯示已完成' }).click()
  const done = region.getByRole('list', { name: '已完成' })
  await expect(done.getByRole('checkbox', { name: `取消完成「${THREE_DAYS}」` })).toHaveAttribute('aria-checked', 'true')
  await done.getByRole('checkbox', { name: `取消完成「${THREE_DAYS}」` }).click()
  await expect(nav(page).getByRole('button', { name: `待辦事項 ${OPEN_COUNT} 項未完成`, exact: true })).toBeVisible()
  await expect.poll(() => mock.readVaultFile(NOTE_PATH)).toContain(`- [ ] ${THREE_DAYS} 📅 ${IN_THREE}`)
})

test('改日期：選「明天」只改 📅（⏰ 時間照舊）、任務換組；沒日期的任務也能排日期', async ({ page }) => {
  await prepare(page)
  const region = await openTodos(page)

  // 逾期的任務改到明天：離開「逾期」組、進「7 天內」，逾期數減 1
  await region.getByRole('button', { name: `改「${OVERDUE}」的日期` }).click()
  await page.getByRole('button', { name: '明天', exact: true }).click()
  await expect.poll(() => mock.readVaultFile(NOTE_PATH)).toContain(`- [ ] ${OVERDUE} 📅 ${TOMORROW}`)
  await expect(region.getByRole('list', { name: '逾期' }).getByText(OVERDUE, { exact: true })).toHaveCount(0)
  await expect(region.getByRole('list', { name: '7 天內' })).toContainText(OVERDUE)
  await expect(region.getByText(`${OPEN_COUNT} 項未完成，其中 1 項逾期`, { exact: true })).toBeVisible()

  // 有時間的任務改到明天：⏰ 保留
  await region.getByRole('button', { name: `改「${TODAY_TIMED}」的日期` }).click()
  await page.getByRole('button', { name: '明天', exact: true }).click()
  await expect.poll(() => mock.readVaultFile(NOTE_PATH)).toContain(`- [ ] ${TODAY_TIMED} 📅 ${TOMORROW} ⏰ 15:00`)

  // 沒有日期的任務排到今天：行尾加上 📅
  const undated = region.getByRole('button', { name: `改「${NO_DATE}」的日期` })
  await expect(undated).toHaveText('排日期')
  await undated.click()
  await page.getByRole('button', { name: '今天', exact: true }).click()
  await expect.poll(() => mock.readVaultFile(NOTE_PATH)).toContain(`- [ ] ${NO_DATE} 📅 ${TODAY}`)
  await expect(region.getByRole('list', { name: '今天' })).toContainText(NO_DATE)
  await expect(region.getByRole('heading', { level: 2, name: '沒有日期' })).toHaveCount(0)
  // 改日期不改未完成數
  await expect(nav(page).getByRole('button', { name: `待辦事項 ${OPEN_COUNT} 項未完成`, exact: true })).toBeVisible()
})

test('顯示已完成切換：多一組「已完成」，關掉就收起；搜尋依標題與筆記名稱過濾', async ({ page }) => {
  await prepare(page)
  const region = await openTodos(page)
  const toggle = region.getByRole('switch', { name: '顯示已完成' })

  await expect(toggle).not.toBeChecked()
  await toggle.click()
  await expect(toggle).toBeChecked()
  await expect(region.getByRole('heading', { level: 2 })).toHaveText(['逾期', '今天', '7 天內', '之後', '沒有日期', '已完成'])
  await expect(region.getByRole('list', { name: '已完成' }).getByRole('checkbox', { name: `取消完成「${DONE}」` })).toBeVisible()
  // 未完成數不變
  await expect(region.getByText(`${OPEN_COUNT} 項未完成，其中 2 項逾期`, { exact: true })).toBeVisible()
  await toggle.click()
  await expect(region.getByRole('heading', { level: 2, name: '已完成' })).toHaveCount(0)

  // 搜尋：標題
  const search = region.getByRole('searchbox', { name: '搜尋任務' })
  await search.fill('報價')
  await expect(region.getByRole('button', { name: `開啟「${TODAY_TIMED}」所在的筆記` })).toBeVisible()
  await expect(region.getByRole('button', { name: `開啟「${OTHER_NOTE_TASK}」所在的筆記` })).toBeVisible()
  await expect(region.getByRole('button', { name: `開啟「${NO_DATE}」所在的筆記` })).toHaveCount(0)
  // 搜尋：筆記名稱（報價單改版.md 的任務）
  await search.fill('報價單改版')
  await expect(region.getByRole('button', { name: `開啟「${OTHER_NOTE_TASK}」所在的筆記` })).toBeVisible()
  await expect(region.getByRole('button', { name: `開啟「${TODAY_TIMED}」所在的筆記` })).toHaveCount(0)
  await search.fill('不存在的關鍵字')
  await expect(region.getByText('找不到符合「不存在的關鍵字」的任務。', { exact: true })).toBeVisible()
})

test('點任務列打開所在的筆記，待辦事項頁收起', async ({ page }) => {
  await prepare(page)
  const region = await openTodos(page)

  await region.getByRole('button', { name: `開啟「${OTHER_NOTE_TASK}」所在的筆記` }).click()
  await expect(region).toBeHidden()
  await expect(page.getByRole('tab', { name: /^報價單改版/, selected: true })).toBeVisible()
})
