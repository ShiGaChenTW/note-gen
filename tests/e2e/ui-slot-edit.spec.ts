// Fork（almanac ALMNC-110.2）：對夥伴說一句話改可自訂區塊。AI 回應用 mockIPC 固定內容（三句固定指令），走 App 真的流程：
// 1.「把總覽的區塊改成先列待釐清問題」：ui_slot_list 對到總覽 → ui_slot_read → 第一次提出的頁面沒過檢查（自動重試一次）→
//   對話下方出現預覽（改後畫面＋文字差異）→ 套用 → 總覽的區塊更新、留前一版。
// 2.「總覽再加上常用連結」：再套用一版 → 區塊上「復原上一版」回到第 1 版 →「回到預設」回到預設內容。
// 3.「把首頁那塊改成只留一句話」：對不到插槽 → 夥伴先用 ask_user_question 問 → 選「領域總覽」→ 預覽 → 放棄 → 不寫任何檔案。
// 真模型的成功率要在非正式 build 用 App 目前的模型實測，這裡只驗證流程。
import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

const FLAG = '可自訂區塊（實驗）'
const OVERVIEW_SLOT = '總覽自訂區塊'
const OVERVIEW_DEFAULT = '這一塊可以自訂：之後對夥伴說一句話，就能換成你想在總覽看到的內容。'
const SLOT_FILE = '.notegen/slots/overview-below-status.openui'
const SENTENCE_1 = '把總覽的區塊改成先列待釐清問題'
const SENTENCE_2 = '總覽再加上常用連結'
const SENTENCE_3 = '把首頁那塊改成只留一句話'
const PAGE_1 = 'root = Page([Paragraph("待釐清問題先列在這裡"), TodoList("待釐清問題", tasks.items)])\ntasks = Query("openVaultTasks", {}, {count: 0, items: []})'
const PAGE_2 = 'root = Page([Paragraph("待釐清問題先列在這裡"), LinkList("常用連結", [Link("專案筆記", "Projects/Plan.md")])])'
const PAGE_3 = 'root = Page([Paragraph("領域頁只留一句話")])'

interface ChatMessage { role?: string, content?: unknown, tool_calls?: unknown }
interface ChatBody { tools?: Array<{ function?: { name?: string } }>, messages?: ChatMessage[] }

let mock: TauriMockController
let pageErrors: string[] = []
let missingMessages: string[] = []

function completion(message: Record<string, unknown>, finishReason = 'stop') {
  return { id: 'e2e', object: 'chat.completion', created: 0, model: 'e2e-chat', choices: [{ index: 0, message: { role: 'assistant', ...message }, finish_reason: finishReason }], usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } }
}

function call(name: string, args: Record<string, unknown>, id: string) {
  return completion({ content: null, tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }, 'tool_calls')
}

function text(content: unknown) {
  return typeof content === 'string' ? content : JSON.stringify(content ?? '')
}

function toolMessage(raw: unknown) {
  const value = text(raw)
  try {
    const parsed = JSON.parse(value) as { message?: unknown, error?: unknown, data?: unknown }
    return { message: String(parsed.message ?? ''), error: String(parsed.error ?? ''), data: parsed.data }
  } catch {
    return { message: value, error: '', data: undefined }
  }
}

/** 每句指令一組固定步驟；第 N 步看最後一則使用者訊息之後已經有幾則工具結果。 */
type Step = (results: ReturnType<typeof toolMessage>[]) => ReturnType<typeof completion>
const SCRIPTS: Record<string, Step[]> = {
  [SENTENCE_1]: [
    () => call('ui_slot_list', { screen: '總覽' }, 'call-1-list'),
    () => call('ui_slot_read', { slotId: 'overview-below-status' }, 'call-1-read'),
    () => call('ui_slot_propose_edit', { slotId: 'overview-below-status', source: 'root = Page([Chart("待釐清問題")])', summary: '先列待釐清問題' }, 'call-1-bad'),
    () => call('ui_slot_propose_edit', { slotId: 'overview-below-status', source: PAGE_1, summary: '先列待釐清問題' }, 'call-1-good'),
    results => completion({ content: results.at(-1)?.error ? '這次沒有改。' : '好，總覽的區塊改好了。' }),
  ],
  [SENTENCE_2]: [
    () => call('ui_slot_list', { screen: '總覽' }, 'call-2-list'),
    () => call('ui_slot_propose_edit', { slotId: 'overview-below-status', source: PAGE_2, summary: '加上常用連結' }, 'call-2-good'),
    () => completion({ content: '加好了。' }),
  ],
  [SENTENCE_3]: [
    () => call('ui_slot_list', { screen: '首頁' }, 'call-3-list'),
    () => call('ask_user_question', { questions: [{ question: '要改哪一塊？', options: [{ label: '總覽狀態區下方' }, { label: '領域總覽' }] }] }, 'call-3-ask'),
    () => call('ui_slot_propose_edit', { slotId: 'domain-overview', source: PAGE_3, summary: '只留一句話' }, 'call-3-good'),
    results => completion({ content: results.at(-1)?.error === 'USER_DISCARDED' ? '好，不改了。' : '改好了。' }),
  ],
}

/** 回傳每次工具結果（依順序），給測試核對夥伴拿到什麼。 */
function scriptPartner() {
  const seen: ReturnType<typeof toolMessage>[] = []
  const recorded = new Map<string, number>()
  mock.setAiHandler(req => {
    if (req.path === '/models') return { object: 'list', data: [{ id: 'e2e-chat', object: 'model', created: 0, owned_by: 'e2e' }] }
    const body = (req.body ?? {}) as ChatBody
    if (!body.tools?.some(tool => tool.function?.name === 'ui_slot_propose_edit')) return completion({ content: 'OK' })
    const messages = body.messages ?? []
    const lastUser = messages.map(message => message.role).lastIndexOf('user')
    const userText = text(messages[lastUser]?.content)
    const entry = Object.entries(SCRIPTS).find(([sentence]) => userText.includes(sentence))
    if (!entry) return completion({ content: '沒有對應的固定指令。' })
    const [sentence, script] = entry
    const results = messages.slice(lastUser + 1).filter(message => message.role === 'tool').map(message => toolMessage(message.content))
    const done = recorded.get(sentence) ?? 0
    seen.push(...results.slice(done))
    recorded.set(sentence, Math.max(done, results.length))
    return script[Math.min(results.length, script.length - 1)](results)
  })
  return seen
}

async function setFlag(page: Page) {
  await page.getByRole('button', { name: '設定', exact: true }).click()
  const settings = page.getByRole('dialog', { name: '設定', exact: true })
  await settings.getByRole('tab', { name: '常規設定' }).click()
  const flag = settings.getByRole('switch', { name: FLAG })
  await flag.click()
  await expect(flag).toBeChecked()
  await expect.poll(() => mock.getStoreKey('almanacUiSlotsV1')).toBe(true)
  await page.keyboard.press('Escape')
  await expect(settings).toHaveCount(0)
}

async function openOverview(page: Page) {
  await page.getByRole('navigation', { name: '主要導覽' }).getByRole('button', { name: '總覽', exact: true }).click()
  const slot = page.getByRole('region', { name: '總覽' }).getByRole('region', { name: OVERVIEW_SLOT })
  await expect(slot).toBeVisible()
  return slot
}

async function say(page: Page, sentence: string) {
  const input = page.getByRole('textbox', { name: '交代一件事，例如：明天 10:00 跟 A 開會' })
  await expect(input).toBeEnabled({ timeout: 20_000 })
  await input.fill(sentence)
  await input.press('Enter')
}

function preview(page: Page) {
  return page.getByRole('region', { name: '區塊修改預覽' })
}

/** 插槽檔與歷史（listVaultFiles 預設略過隱藏路徑，要加 includeHidden）。 */
function slotFiles() {
  return mock.listVaultFiles({ includeHidden: true }).filter(path => path.startsWith('.notegen/slots/')).sort()
}

/** 筆記（不含隱藏路徑）與內容，用來確認夥伴沒有動到筆記。 */
function notes() {
  return Object.fromEntries(mock.listVaultFiles().sort().map(path => [path, mock.readVaultFile(path)]))
}

/** 原有的筆記都還在、內容沒變（App 自己新增的檔案，例如今天的日誌，不算夥伴改的）。 */
function expectNotesUnchanged(before: Record<string, string>) {
  expect(Object.keys(before)).toContain('Projects/Plan.md')
  for (const [path, content] of Object.entries(before)) expect(mock.readVaultFile(path), path).toBe(content)
}

test.beforeEach(async ({ page }) => {
  pageErrors = []
  missingMessages = []
  page.on('pageerror', error => pageErrors.push(error.message))
  page.on('console', message => { if (/MISSING_MESSAGE/.test(message.text())) missingMessages.push(message.text()) })
  mock = await setupTauriMock(page)
  mock.writeVaultFile('Projects/Plan.md', '# 計畫\n\n- [ ] 確認待釐清問題\n')
  await page.goto('/core/main')
  await waitForMainBoot(page)
  await setFlag(page)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.join('; ')}`).toEqual([])
  expect(missingMessages).toEqual([])
})

test('說「把總覽的區塊改成…」：檢查失敗自動重試 → 預覽 → 套用 → 區塊更新；再改一版後復原上一版、回到預設', async ({ page }) => {
  test.setTimeout(120_000)
  const results = scriptPartner()
  const notesBefore = notes()
  const slot = await openOverview(page)
  await expect(slot).toContainText(OVERVIEW_DEFAULT)

  await say(page, SENTENCE_1)
  const panel = preview(page)
  await expect(panel).toBeVisible({ timeout: 20_000 })
  // 第一次的頁面用了白名單外的元件：沒進預覽，夥伴收到原因後重試一次
  expect(results.map(result => result.error)).toContain('INVALID_UI_SLOT_PAGE')
  await expect(panel.getByRole('heading', { name: '要改的區塊：總覽自訂區塊' })).toBeVisible()
  await expect(panel.getByRole('region', { name: '改後畫面' })).toContainText('待釐清問題先列在這裡')
  await expect(panel.getByRole('region', { name: '改後畫面' })).toContainText('確認待釐清問題')
  const diff = panel.getByRole('list', { name: '文字差異' })
  await expect(diff).toContainText(`− root = Page([Paragraph("${OVERVIEW_DEFAULT}")])`)
  await expect(diff).toContainText('+ tasks = Query("openVaultTasks"')
  // 按套用之前什麼都沒寫
  expect(slotFiles()).toEqual([])

  await panel.getByRole('button', { name: '套用' }).click()
  await expect(panel).toHaveCount(0)
  await expect(slot).toContainText('待釐清問題先列在這裡')
  await expect(slot.getByText('確認待釐清問題')).toBeVisible()
  await expect(page.getByText('好，總覽的區塊改好了。').first()).toBeVisible()
  expect(mock.readVaultFile(SLOT_FILE)).toContain('待釐清問題先列在這裡')
  // 只多了插槽檔與一份前一版
  const written = slotFiles()
  expect(written).toHaveLength(2)
  expect(written).toContain(SLOT_FILE)
  expect(written.find(path => path !== SLOT_FILE)).toMatch(/^\.notegen\/slots\/history\/overview-below-status\/\d{8}T\d{9}Z-\d{3}\.openui$/)
  // 筆記一個字都沒動
  expectNotesUnchanged(notesBefore)

  await say(page, SENTENCE_2)
  await expect(preview(page)).toBeVisible({ timeout: 20_000 })
  await expect(preview(page).getByRole('region', { name: '改後畫面' }).getByRole('link', { name: '專案筆記' })).toBeVisible()
  await preview(page).getByRole('button', { name: '套用' }).click()
  await expect(slot.getByRole('link', { name: '專案筆記' })).toBeVisible()
  await expect(page.getByText('加好了。').first()).toBeVisible()
  expect(slotFiles().filter(path => path.startsWith('.notegen/slots/history/overview-below-status/'))).toHaveLength(2)
  expectNotesUnchanged(notesBefore)

  // 復原上一版：回到第一句改的版本
  await slot.getByRole('button', { name: '復原上一版' }).click()
  await expect(slot.getByRole('link', { name: '專案筆記' })).toHaveCount(0)
  await expect(slot.getByText('確認待釐清問題')).toBeVisible()
  expect(mock.readVaultFile(SLOT_FILE)).toContain('openVaultTasks')

  // 回到預設
  await slot.getByRole('button', { name: '回到預設' }).click()
  await expect(slot).toContainText(OVERVIEW_DEFAULT)
  await expect.poll(() => slotFiles().includes(SLOT_FILE)).toBe(false)
  // 回到預設也留了版本，可以再復原
  await expect(slot.getByRole('button', { name: '復原上一版' })).toBeVisible()
})

test('說了對不到的畫面：夥伴先問是哪一塊 → 預覽 → 放棄，不寫任何檔案', async ({ page }) => {
  test.setTimeout(120_000)
  const results = scriptPartner()
  const notesBefore = notes()
  await say(page, SENTENCE_3)

  // 對不到插槽：夥伴先問使用者
  const option = page.getByRole('radio', { name: '領域總覽' })
  await expect(option).toBeVisible({ timeout: 20_000 })
  expect(results[0]?.data).toMatchObject({ match: 'none' })
  await option.click()

  const panel = preview(page)
  await expect(panel).toBeVisible({ timeout: 20_000 })
  await expect(panel.getByRole('heading', { name: '要改的區塊：領域總覽自訂區塊' })).toBeVisible()
  await expect(panel.getByRole('region', { name: '改後畫面' })).toContainText('領域頁只留一句話')

  await panel.getByRole('button', { name: '放棄' }).click()
  await expect(panel).toHaveCount(0)
  await expect(page.getByText('好，不改了。')).toBeVisible()
  expect(results.map(result => result.error)).toContain('USER_DISCARDED')
  expect(slotFiles()).toEqual([])
  expect(mock.listVaultFiles({ includeHidden: true }).some(path => path.startsWith('.notegen/slots'))).toBe(false)
  expectNotesUnchanged(notesBefore)
})
