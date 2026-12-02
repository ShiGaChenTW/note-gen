// Fork（almanac ALMNC-119.2）：行事曆頁。
// 月／週／日／事件四種視圖（切換保留目前日期、重開後記得視圖）、帶數量的篩選分頁與搜尋、點卡片開右側詳情面板、
// 在面板接受秘書的時段提案（可先改時間；行事曆沒開放存取時提示一樣是權限問題）。
// - 時間固定在「今天 10:00」（瀏覽器端 Date 偏移，同 overview.spec.ts）。事件、任務、提案全放在今天，避免星期幾讓它們跑出本週。
// - 秘書提案照 src/lib/timeslots/service.ts 的形狀預先放進 store.json 的 collectItems；接受時段要求行事曆已授權（calendarAccess: 'granted'）。
import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

let mock: TauriMockController
let pageErrors: Error[] = []
let missingMessages: string[] = []

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

const NOW = (() => {
  const real = new Date()
  return new Date(real.getFullYear(), real.getMonth(), real.getDate(), 10, 0, 0)
})()
const TODAY = `${NOW.getFullYear()}-${pad(NOW.getMonth() + 1)}-${pad(NOW.getDate())}`
const JOURNAL_PATH = `20 Journal/21 Daily/${TODAY.replaceAll('-', '')}.md`
const MIDNIGHT = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate()).getTime()
const at = (hour: number, minute = 0) => MIDNIGHT + (hour * 60 + minute) * 60_000

const TIMED_TASK = '準備週報素材'
const SLOT_TASK = '寫週報'
const EVENTS = [
  { id: 'review', title: '產品審查', start: at(11), end: at(12), allDay: false, calendar: 'Work' },
  { id: 'call', title: '客戶電話', start: at(11, 30), end: at(12, 30), allDay: false, calendar: 'Work' },
  { id: 'uat', title: 'UAT 截止', start: MIDNIGHT, end: MIDNIGHT + 24 * 3_600_000, allDay: true, calendar: 'Work' },
]

function journal() {
  return `# ${TODAY}\n\n- [ ] ${TIMED_TASK} 📅 ${TODAY} ⏰ 15:00\n- [ ] ${SLOT_TASK} 📅 ${TODAY}\n`
}

async function pinClockAtTen(page: Page) {
  const offset = NOW.getTime() - Date.now()
  await page.addInitScript((ms: number) => {
    window.localStorage.setItem('__e2e_clock_offset_ms', String(ms))
  }, offset)
}

/** 建 mock、固定時鐘、寫入今天的日誌與秘書的 14:00 時段提案。 */
async function prepare(page: Page, calendarAccess: 'granted' | 'denied' = 'granted', events = EVENTS) {
  mock = await setupTauriMock(page, { fsWatch: true, calendarAccess, calendarEvents: events })
  await pinClockAtTen(page)
  const content = journal()
  mock.writeVaultFile(JOURNAL_PATH, content)
  const lines = content.split('\n')
  const line = lines.findIndex(entry => entry.includes(SLOT_TASK))
  mock.setStoreKey('collectItems', [{
    id: `scheduler::${TODAY}`,
    input: { kind: 'text', text: '' },
    createdAt: NOW.getTime(),
    state: 'ready',
    proposals: [{
      id: '1', kind: 'event', title: SLOT_TASK, body: '', due: TODAY, time: '14:00', tags: [],
      slot: { workspace: '', path: JOURNAL_PATH, line, raw: lines[line] },
      status: 'wait',
    }],
  }])
}

async function openCalendar(page: Page) {
  await page.goto('/core/main')
  await waitForMainBoot(page)
  await page.getByRole('navigation', { name: '主要導覽' }).getByRole('button', { name: '行事曆', exact: true }).click()
  const region = page.getByRole('region', { name: '行事曆', exact: true })
  await expect(region.getByRole('heading', { name: '行事曆', level: 1 })).toBeVisible()
  return region
}

test.beforeEach(({ page }) => {
  pageErrors = []
  missingMessages = []
  page.on('pageerror', error => pageErrors.push(error))
  page.on('console', message => {
    if (message.text().includes('MISSING_MESSAGE')) missingMessages.push(message.text())
  })
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toHaveLength(0)
  expect(missingMessages).toEqual([])
})

test('頁首有標題、說明與帶數量的四個分頁；切分頁、搜尋都會改卡片與數量', async ({ page }) => {
  await prepare(page)
  const calendar = await openCalendar(page)

  await expect(calendar.getByText('事件、有時間的待辦事項，以及夥伴排進來的提案。')).toBeVisible()
  // 事件 3（含全天的 UAT 截止）＋待辦事項 2＋提案 1
  await expect(calendar.getByRole('tab', { name: /^全部\s*6$/ })).toHaveAttribute('aria-selected', 'true')
  await expect(calendar.getByRole('tab', { name: /^事件\s*3$/ })).toBeVisible()
  await expect(calendar.getByRole('tab', { name: /^待辦事項\s*2$/ })).toBeVisible()
  await expect(calendar.getByRole('tab', { name: /^提案\s*1$/ })).toBeVisible()

  await calendar.getByRole('tab', { name: /^提案/ }).click()
  await expect(calendar.getByRole('button', { name: new RegExp(`^提案：.*${SLOT_TASK}`) })).toBeVisible()
  await expect(calendar.getByRole('button', { name: /產品審查/ })).toHaveCount(0)

  await calendar.getByRole('tab', { name: /^全部/ }).click()
  await calendar.getByRole('searchbox', { name: '搜尋行事曆' }).fill('審查')
  await expect(calendar.getByRole('tab', { name: /^全部\s*1$/ })).toBeVisible()
  await expect(calendar.getByRole('tab', { name: /^待辦事項\s*0$/ })).toBeVisible()
  await expect(calendar.getByRole('button', { name: /^事件：11:00–12:00 · 產品審查/ })).toBeVisible()
})

test('週視圖：全天列、現在時間線，四種卡片分得出來，重疊的事件並排不互相遮住', async ({ page }) => {
  await prepare(page)
  const calendar = await openCalendar(page)

  await expect(calendar.getByRole('list', { name: `全天 ${TODAY}` }).getByRole('button', { name: /^事件：全天 · UAT 截止/ })).toBeVisible()
  await expect(calendar.getByRole('img', { name: '現在 10:00' })).toBeVisible()
  await expect(calendar.getByRole('button', { name: new RegExp(`^待辦事項：15:00–15:30 · ${TIMED_TASK}`) })).toBeVisible()
  await expect(calendar.getByRole('button', { name: new RegExp(`^提案：14:00–14:30 · ${SLOT_TASK}`) })).toBeVisible()

  const first = await calendar.getByRole('button', { name: /^事件：11:00–12:00 · 產品審查/ }).boundingBox()
  const second = await calendar.getByRole('button', { name: /^事件：11:30–12:30 · 客戶電話/ }).boundingBox()
  expect(first && second).toBeTruthy()
  // 同一欄裡左右並排：一張的右緣不超過另一張的左緣
  expect(Math.min(first!.x + first!.width, second!.x + second!.width)).toBeLessThanOrEqual(Math.max(first!.x, second!.x) + 1)
})

test('切換月、週、日、事件視圖保留目前日期；視圖選擇重開 App 後還在', async ({ page }) => {
  await prepare(page)
  let calendar = await openCalendar(page)
  const range = () => calendar.getByLabel(/^日期範圍/)
  await expect(calendar.getByRole('button', { name: '週', exact: true, pressed: true })).toBeVisible()

  // 往後一週，日期離開今天；之後每個視圖都要停在這個日期附近
  await calendar.getByRole('button', { name: '下一週' }).click()
  const target = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + 7)

  await calendar.getByRole('button', { name: '月', exact: true }).click()
  await expect(range()).toContainText(`${target.getFullYear()}年${target.getMonth() + 1}月`)
  await expect(calendar.getByRole('button', { name: new RegExp(`^看這一天：${target.getMonth() + 1}月${target.getDate()}日`) })).toBeVisible()

  await calendar.getByRole('button', { name: '日', exact: true }).click()
  await expect(range()).toContainText(`${target.getMonth() + 1}月${target.getDate()}日`)
  await expect(calendar.getByRole('button', { name: '後一天' })).toBeVisible()

  await calendar.getByRole('button', { name: '事件', exact: true }).click()
  await expect(calendar.getByRole('button', { name: '下一週' })).toBeVisible()
  // 下一週沒有任何東西
  await expect(calendar.getByText('沒有符合的項目。')).toBeVisible()
  await calendar.getByRole('button', { name: '今天' }).click()
  await expect(calendar.getByRole('region', { name: new RegExp(`^${NOW.getMonth() + 1}月${NOW.getDate()}日`) })).toBeVisible()
  await expect(calendar.getByRole('button', { name: /^事件：11:00–12:00 · 產品審查/ })).toBeVisible()

  // 月視圖：今天那格列出今天的東西，點日期數字切到日視圖
  await calendar.getByRole('button', { name: '月', exact: true }).click()
  await expect(calendar.getByRole('region', { name: new RegExp(`^${NOW.getMonth() + 1}月${NOW.getDate()}日.*，6 項$`) })).toBeVisible()

  // 重開：視圖存在 store.json
  await page.reload()
  await waitForMainBoot(page)
  await page.getByRole('navigation', { name: '主要導覽' }).getByRole('button', { name: '行事曆', exact: true }).click()
  calendar = page.getByRole('region', { name: '行事曆', exact: true })
  await expect(calendar.getByRole('button', { name: '月', exact: true, pressed: true })).toBeVisible()
})

test('點事件打開右側詳情面板，Esc 先收面板，頁面還在', async ({ page }) => {
  await prepare(page)
  const calendar = await openCalendar(page)

  await calendar.getByRole('button', { name: /^事件：11:00–12:00 · 產品審查/ }).click()
  const panel = calendar.getByRole('complementary', { name: '事件詳情' })
  await expect(panel.getByText('產品審查')).toBeVisible()
  await expect(panel.getByText('行事曆事件在這裡只讀，要修改請到行事曆 App。')).toBeVisible()
  await expect(panel.getByText('11:00–12:00')).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(calendar.getByRole('heading', { name: '行事曆', level: 1 })).toBeVisible()
})

test('提案卡在面板並排對照，改時間後接受：時段寫回任務，提案變成一般的待辦事項卡', async ({ page }) => {
  // 全天事件會讓整天都算忙碌、沒有空檔可排（src/lib/timeslots/model.ts slotContext），這支測試不放它
  await prepare(page, 'granted', EVENTS.filter(event => !event.allDay))
  const calendar = await openCalendar(page)

  await calendar.getByRole('button', { name: new RegExp(`^提案：14:00–14:30 · ${SLOT_TASK}`) }).click()
  const panel = calendar.getByRole('complementary', { name: '事件詳情' })
  await expect(panel.getByRole('region', { name: '秘書提案' })).toContainText('14:00–14:30')
  await expect(panel.getByRole('region', { name: '你確認的' })).toContainText('14:00–14:30')

  await panel.getByRole('button', { name: '改時間' }).click()
  await panel.getByLabel('開始時間').fill('16:00')
  await expect(panel.getByRole('region', { name: '你確認的' })).toContainText('16:00–16:30')
  await expect(panel.getByRole('region', { name: '秘書提案' })).toContainText('14:00–14:30')
  await panel.getByRole('button', { name: '接受' }).click()

  // 提案消失、同一個任務以 16:00 的待辦事項卡出現；面板跟過去，數量一起更新
  await expect(calendar.getByRole('button', { name: new RegExp(`^待辦事項：16:00–16:30 · ${SLOT_TASK}`) })).toBeVisible()
  await expect(calendar.getByRole('button', { name: /^提案：/ })).toHaveCount(0)
  await expect(calendar.getByRole('tab', { name: /^提案\s*0$/ })).toBeVisible()
  await expect(calendar.getByRole('complementary', { name: '事件詳情' }).getByText('已排定')).toBeVisible()
  await expect.poll(() => mock.readVaultFile(JOURNAL_PATH).split('\n').find(entry => entry.includes(SLOT_TASK)))
    .toBe(`- [ ] ${SLOT_TASK} 📅 ${TODAY} ⏰ 16:00`)
})

test('ALMNC-116：行事曆沒開放存取時在面板按「接受」，提示說是權限問題；提案留著、任務檔不動', async ({ page }) => {
  await prepare(page, 'denied')
  const content = mock.readVaultFile(JOURNAL_PATH)
  const calendar = await openCalendar(page)

  await calendar.getByRole('button', { name: new RegExp(`^提案：14:00–14:30 · ${SLOT_TASK}`) }).click()
  await calendar.getByRole('complementary', { name: '事件詳情' }).getByRole('button', { name: '接受' }).click()

  await expect(page.getByText('行事曆還沒開放存取，無法把任務排進這個時段。')).toBeVisible()
  await expect(page.getByRole('button', { name: '開啟行事曆權限' })).toBeVisible()
  await expect(calendar.getByRole('button', { name: new RegExp(`^提案：14:00–14:30 · ${SLOT_TASK}`) })).toBeVisible()
  expect(mock.readVaultFile(JOURNAL_PATH)).toBe(content)
})
