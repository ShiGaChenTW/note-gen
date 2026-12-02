// Fork（almanac ALMNC-113.3）：總覽流程。打開 App 預設落在總覽 → 勾任務數字同步並寫回 → 今日誌整理（有新內容、重新整理、失敗退回原文）
// → 秘書時段提案接受後工作台與狀態數字一起減少 → 狀態三格各自跳轉。
// - 時間固定在「今天 10:00」（瀏覽器端 Date 偏移，日期不變、時間照走），招呼語是「早安」，秘書的 14:00 時段一定還沒過。
// - 今天的日誌筆記在啟動前寫進暫存筆記庫；任務都帶 📅 日期，不靠「日誌日期＝到期日」的推論。
// - 今日誌整理不等 2 分鐘去抖（已有單元測試），一律按「重新整理」；模型回覆用 mock AI handler。
// - 秘書的時段提案照 service.ts 寫入的形狀預先放進 store.json 的 collectItems（產生提案要真的模型挑時段，這裡只驗接受之後）；
//   接受時段要求行事曆已授權，那支測試用 tauri-mock 的 calendarAccess: 'granted'。
import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type AiRequestInput, type TauriMockController } from './tauri-mock'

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
// 預設日誌資料夾與檔名格式（src/lib/daily/format.ts 的 DEFAULT_DAILY_FOLDER／DEFAULT_DAILY_PATTERN）
const JOURNAL_PATH = `20 Journal/21 Daily/${TODAY.replaceAll('-', '')}.md`

const TODAY_TASK = '回覆設計組的報價'
const OVERDUE_TASK = '整理上週發票'
const SLOT_TASK = '寫週報'

function journal(extra = ''): string {
  return [
    // 不帶 id：補號掃描（id-scan-service）會改寫 frontmatter；今日誌整理比的是正文（ALMNC-117），不會因此標「有新內容」
    `# ${TODAY}`,
    '',
    `- [ ] ${TODAY_TASK} 📅 ${TODAY}`,
    `- [ ] ${OVERDUE_TASK} 📅 ${YESTERDAY}`,
    '',
    '早上和設計組對過首頁的版型，決定先做手機版。',
    '',
    '報價單還在等廠商回覆，週五前要定案。',
    ...(extra ? ['', extra] : []),
    '',
  ].join('\n')
}

/** 瀏覽器端的 Date 固定偏移到今天 10:00（tauri-mock 的 Date 每次呼叫都讀這個值）。 */
async function pinClockAtTen(page: Page) {
  const offset = NOW.getTime() - Date.now()
  await page.addInitScript((ms: number) => {
    window.localStorage.setItem('__e2e_clock_offset_ms', String(ms))
  }, offset)
}

async function openApp(page: Page) {
  await page.goto('/core/main')
  await waitForMainBoot(page)
}

function overview(page: Page) {
  return page.getByRole('region', { name: '總覽' })
}

function isDigestPrompt(req: AiRequestInput): boolean {
  return JSON.stringify(req.body ?? '').includes('下面是 Scott 今天的日誌筆記')
}

function completion(content: string) {
  return {
    id: 'chatcmpl-e2e-digest',
    object: 'chat.completion',
    created: 0,
    model: 'e2e-chat',
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
  }
}

test.beforeEach(({ page }) => {
  pageErrors = []
  page.on('pageerror', error => {
    pageErrors.push(error)
  })
})

/** 每支測試先呼叫：建 mock、固定時鐘、寫入今天的日誌。calendarAccess 預設同 mock（unavailable）。 */
async function prepare(page: Page, options: { calendarAccess?: 'granted' | 'denied' } = {}) {
  // 外部改日誌（writeVaultFileExternally）要靠檔案監看事件讓索引的修改時間變新
  mock = await setupTauriMock(page, { fsWatch: true, ...options })
  await pinClockAtTen(page)
  mock.setStoreKey('userName', 'Scott')
  mock.writeVaultFile(JOURNAL_PATH, journal())
}

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toHaveLength(0)
})

test('打開 App 預設落在總覽：招呼語接使用者名稱、說明句數字正確，沒有「總覽」大標與日期列', async ({ page }) => {
  await prepare(page)
  await openApp(page)

  const screen = overview(page)
  await expect(screen).toBeVisible()
  await expect(screen.getByRole('heading', { level: 1 })).toHaveText('早安，Scott')
  // 沒有行程（行事曆未授權、任務都沒時間）；待辦 2 件，其中逾期 1 件
  await expect(screen.getByText('待辦 2 件，其中 1 件已經逾期。', { exact: true })).toBeVisible()
  await expect(screen.getByRole('heading', { name: '總覽', exact: true })).toHaveCount(0)
  await expect(page.getByLabel(/^日期列/)).toHaveCount(0)
  await expect(page.getByRole('button', { name: '往前一週' })).toHaveCount(0)
})

test('ALMNC-114：在設定填「你的名字」，回到總覽招呼語立刻換名字；清空後只打招呼', async ({ page }) => {
  await prepare(page)
  await openApp(page)
  const heading = overview(page).getByRole('heading', { level: 1 })
  await expect(heading).toHaveText('早安，Scott')

  await page.getByRole('button', { name: '設定', exact: true }).click()
  const settings = page.getByRole('dialog', { name: '設定' })
  // 設定打開預設在「關於」；你的名字在「常規設定」
  await settings.getByRole('tab', { name: '常規設定', exact: true }).click()
  const field = settings.getByRole('textbox', { name: '你的名字' })
  await expect(field).toHaveValue('Scott')
  await field.fill('  Mia  ')
  await field.press('Enter')
  await expect(field).toHaveValue('Mia')
  await expect.poll(() => mock.getStoreKey('userName')).toBe('Mia')
  await page.keyboard.press('Escape')
  await expect(settings).toBeHidden()
  await expect(heading).toHaveText('早安，Mia')

  // 清空：只打招呼，不留多餘標點
  await page.getByRole('button', { name: '設定', exact: true }).click()
  await settings.getByRole('tab', { name: '常規設定', exact: true }).click()
  await settings.getByRole('textbox', { name: '你的名字' }).fill('')
  await settings.getByRole('textbox', { name: '你的名字' }).press('Enter')
  await expect.poll(() => mock.getStoreKey('userName')).toBeUndefined()
  await page.keyboard.press('Escape')
  await expect(heading).toHaveText('早安')
})

test('勾選任務：任務區與說明句的數字同步更新，並寫回日誌檔', async ({ page }) => {
  await prepare(page)
  await openApp(page)
  const screen = overview(page)
  const tasks = screen.getByRole('region', { name: '任務' })

  await expect(tasks.getByText('今天 0 / 2', { exact: true })).toBeVisible()
  await expect(screen.getByText('待辦 2 件，其中 1 件已經逾期。', { exact: true })).toBeVisible()

  await tasks.getByRole('checkbox', { name: `完成「${TODAY_TASK}」` }).click()

  await expect(tasks.getByRole('checkbox', { name: `取消完成「${TODAY_TASK}」` })).toHaveAttribute('aria-checked', 'true')
  await expect(tasks.getByText('今天 1 / 2', { exact: true })).toBeVisible()
  await expect(screen.getByText('待辦 1 件，其中 1 件已經逾期。', { exact: true })).toBeVisible()
  await expect.poll(() => mock.readVaultFile(JOURNAL_PATH)).toMatch(new RegExp(`^- \\[x\\] ${TODAY_TASK} .*✅ ${TODAY}`, 'm'))
  // 另一個任務原封不動
  expect(mock.readVaultFile(JOURNAL_PATH)).toContain(`- [ ] ${OVERDUE_TASK} 📅 ${YESTERDAY}`)
})

test('今日誌整理：重新整理後出現條列，改了日誌標「有新內容」，模型失敗時退回日誌原文', async ({ page }) => {
  await prepare(page)
  let digestCalls = 0
  let failDigest = false
  mock.setAiHandler(req => {
    if (req.path === '/models') return { object: 'list', data: [{ id: 'e2e-chat', object: 'model', created: 0, owned_by: 'e2e' }] }
    if (!isDigestPrompt(req)) return completion('OK')
    digestCalls++
    if (failDigest) throw new Error('Mock digest model error')
    return completion(JSON.stringify({
      happened: ['和設計組定案先做手機版首頁'],
      pending: ['廠商報價還沒回，週五前要定案'],
      tasks: [],
    }))
  })
  await openApp(page)
  const digest = overview(page).getByRole('region', { name: '今日誌整理' })

  // 打開總覽不重跑：還沒整理過，先顯示日誌最後 3 段原文
  await expect(digest.getByText('指揮官還沒整理今天的日誌，先顯示最後 3 段原文。')).toBeVisible()
  await expect(digest.getByRole('list', { name: '日誌最後 3 段原文' })).toContainText('報價單還在等廠商回覆')
  expect(digestCalls).toBe(0)

  // 手動重新整理 → 指揮官整理成條列
  await digest.getByRole('button', { name: '重新整理' }).click()
  await expect(digest.getByRole('list', { name: '發生了什麼' }).getByRole('listitem')).toHaveText(['和設計組定案先做手機版首頁'])
  await expect(digest.getByRole('list', { name: '卡住或還沒定的事' }).getByRole('listitem')).toHaveText(['廠商報價還沒回，週五前要定案'])
  await expect(digest.getByText('有新內容', { exact: true })).toHaveCount(0)
  expect(digestCalls).toBe(1)

  // ALMNC-117：在總覽勾完成任務會改寫日誌（[x]、✅ 日期），但不算新內容
  const tasks = overview(page).getByRole('region', { name: '任務' })
  await tasks.getByRole('checkbox', { name: `完成「${TODAY_TASK}」` }).click()
  await expect.poll(() => mock.readVaultFile(JOURNAL_PATH)).toMatch(new RegExp(`^- \\[x\\] ${TODAY_TASK} .*✅ ${TODAY}`, 'm'))
  await expect(tasks.getByRole('checkbox', { name: `取消完成「${TODAY_TASK}」` })).toHaveAttribute('aria-checked', 'true')
  await expect(digest.getByText('有新內容', { exact: true })).toHaveCount(0)

  // App 外改了日誌（例如 Obsidian）：索引的修改時間變新，標「有新內容」，條列先留著
  mock.writeVaultFileExternally(JOURNAL_PATH, journal('下午決定把發表會延到下週。'))
  await expect(digest.getByText('有新內容', { exact: true })).toBeVisible()
  await expect(digest.getByRole('list', { name: '發生了什麼' })).toBeVisible()

  // 模型失敗 → 退回日誌最後 3 段原文（含剛加的那段）並說明原因
  failDigest = true
  await digest.getByRole('button', { name: '重新整理' }).click()
  await expect(digest.getByText('指揮官這次沒整理成功，先顯示日誌最後 3 段原文。')).toBeVisible()
  const original = digest.getByRole('list', { name: '日誌最後 3 段原文' })
  await expect(original).toContainText('下午決定把發表會延到下週。')
  await expect(original.getByRole('listitem')).toHaveCount(3)
  await expect(digest.getByRole('list', { name: '發生了什麼' })).toHaveCount(0)
  expect(digestCalls).toBe(2)
})

test('秘書時段提案在行程區按「接受」：工作台件數與狀態區數字一起減少，時段寫回任務', async ({ page }) => {
  // 接受時段要求行事曆已授權（src/lib/timeslots/apply.ts）
  await prepare(page, { calendarAccess: 'granted' })
  const content = `${journal().trimEnd()}\n- [ ] ${SLOT_TASK} 📅 ${TODAY}\n`
  mock.writeVaultFile(JOURNAL_PATH, content)
  const lines = content.split('\n')
  const line = lines.findIndex(entry => entry.includes(SLOT_TASK))
  // 形狀同 src/lib/timeslots/service.ts 的 addProposals（秘書提的 30 分鐘時段）
  mock.setStoreKey('collectItems', [{
    id: `scheduler::${TODAY}`,
    input: { kind: 'text', text: '' },
    createdAt: NOW.getTime(),
    state: 'ready',
    proposals: [{
      id: '1',
      kind: 'event',
      title: SLOT_TASK,
      body: '',
      due: TODAY,
      time: '14:00',
      tags: [],
      slot: { workspace: '', path: JOURNAL_PATH, line, raw: lines[line] },
      status: 'wait',
    }],
  }])
  await openApp(page)

  const screen = overview(page)
  const nav = page.getByRole('navigation', { name: '主要導覽' })
  const status = screen.getByRole('region', { name: '狀態' })
  // 工作台審核＝日誌裡的 3 個任務（日程）＋秘書的 1 個時段提案。任務稍後才進審核清單，所以斷言完整數字，等它落定。
  await expect(nav.getByRole('button', { name: '工作台 4 件', exact: true })).toBeVisible()
  await expect(status.getByRole('button', { name: '工作台 4 件待審核', exact: true })).toBeVisible()
  await expect(nav.getByRole('button', { name: '待辦事項 3 項未完成', exact: true })).toBeVisible()

  const schedule = screen.getByRole('list', { name: '行程' })
  await expect(schedule.getByRole('listitem').filter({ hasText: SLOT_TASK })).toContainText('提案 · 秘書')
  await schedule.getByRole('button', { name: `接受「${SLOT_TASK}」` }).click()

  // 提案從行程區消失，同一個任務改以 14:00 的任務出現；工作台與狀態區一起少 1 件
  await expect(schedule.getByRole('button', { name: `接受「${SLOT_TASK}」` })).toHaveCount(0)
  await expect(schedule.getByRole('listitem').filter({ hasText: SLOT_TASK })).toContainText('任務')
  await expect(nav.getByRole('button', { name: '工作台 3 件', exact: true })).toBeVisible()
  await expect(status.getByRole('button', { name: '工作台 3 件待審核', exact: true })).toBeVisible()
  // 時段寫回日誌裡那個任務（setTaskSchedule：📅 日期後面加 ⏰ 時間）
  await expect.poll(() => mock.readVaultFile(JOURNAL_PATH).split('\n').find(entry => entry.includes(SLOT_TASK)))
    .toBe(`- [ ] ${SLOT_TASK} 📅 ${TODAY} ⏰ 14:00`)
})

test('ALMNC-116：行事曆沒開放存取時按「接受」，提示說是權限問題並可去開權限；任務檔不動、提案留著', async ({ page }) => {
  await prepare(page, { calendarAccess: 'denied' })
  const content = `${journal().trimEnd()}\n- [ ] ${SLOT_TASK} 📅 ${TODAY}\n`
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
  await openApp(page)

  const screen = overview(page)
  const status = screen.getByRole('region', { name: '狀態' })
  await expect(status.getByRole('button', { name: '工作台 4 件待審核', exact: true })).toBeVisible()
  const schedule = screen.getByRole('list', { name: '行程' })
  await schedule.getByRole('button', { name: `接受「${SLOT_TASK}」` }).click()

  await expect(page.getByText('行事曆還沒開放存取，無法把任務排進這個時段。')).toBeVisible()
  await expect(page.getByRole('button', { name: '開啟行事曆權限' })).toBeVisible()
  await expect(page.getByText('此時段已無法使用，或原任務已變更。')).toHaveCount(0)
  // 提案還在、件數不變、任務檔沒被改
  await expect(schedule.getByRole('button', { name: `接受「${SLOT_TASK}」` })).toBeVisible()
  await expect(status.getByRole('button', { name: '工作台 4 件待審核', exact: true })).toBeVisible()
  expect(mock.readVaultFile(JOURNAL_PATH)).toBe(content)
})

test('點狀態區三個數字：分別打開工作台審核、資料源，以及對話頁的專案分組', async ({ page }) => {
  await prepare(page)
  // 進行中專案 1 個；對話頁有一段掛在這個專案的對話
  mock.writeVaultFile('40 專案/電子紙.md', '---\nid: N-20261101-090000-EP01\ntype: project\ntitle: 電子紙\n---\n# 電子紙\n\n目標：做出電子紙簡報。\n')
  mock.setStoreKey('threadProjects', { 'e2e-s1': '電子紙' })
  await openApp(page)
  await expect.poll(() =>
    mock.querySql<{ name: string }>(
      "SELECT name FROM pragma_table_info('conversations') WHERE name IN ('syncId', 'syncUpdatedAt', 'deletedAt')",
    ).length,
  ).toBe(3)
  const now = Date.now()
  mock.execSql(
    'INSERT INTO conversations (syncId, syncUpdatedAt, title, createdAt, updatedAt, messageCount, isPinned) VALUES (?, ?, ?, ?, ?, ?, 0)',
    ['e2e-s1', now, '電子紙排版討論', now, now, 2],
  )
  await page.reload()
  await waitForMainBoot(page)

  const screen = overview(page)
  const status = screen.getByRole('region', { name: '狀態' })
  await expect(status.getByRole('button', { name: /^進行中專案/ })).toContainText('1')

  // 工作台 → 審核分頁
  await status.getByRole('button', { name: /^工作台/ }).click()
  const workbench = page.getByRole('region', { name: '工作台' })
  await expect(workbench).toBeVisible()
  await expect(workbench.getByRole('tab', { name: /^審核/ })).toHaveAttribute('aria-selected', 'true')
  await expect(screen).toBeHidden()

  // 資料源 → 工作台的資料源分頁
  await page.getByRole('navigation', { name: '主要導覽' }).getByRole('button', { name: '總覽', exact: true }).click()
  await status.getByRole('button', { name: /^資料源/ }).click()
  await expect(workbench).toBeVisible()
  await expect(workbench.getByRole('tab', { name: /^資料源/ })).toHaveAttribute('aria-selected', 'true')

  // 進行中專案 → 對話頁，依專案分組
  await page.getByRole('navigation', { name: '主要導覽' }).getByRole('button', { name: '總覽', exact: true }).click()
  await status.getByRole('button', { name: /^進行中專案/ }).click()
  const threads = page.getByRole('region', { name: '對話' })
  await expect(threads).toBeVisible()
  await expect(threads.getByRole('group', { name: '分組方式' }).getByRole('button', { name: '依專案' })).toHaveAttribute('aria-pressed', 'true')
  const list = threads.getByRole('list', { name: '對話串' })
  await expect(list.getByRole('button', { name: /電子紙/ }).first()).toBeVisible()
  await expect(list.getByRole('button', { name: '「電子紙」的專案動作' })).toBeAttached()
})
