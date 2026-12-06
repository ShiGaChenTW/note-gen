// Fork（almanac ALMNC-110.3）：領域頁整頁試點。AI 回應用 mockIPC 固定內容（兩句固定指令），走 App 真的流程：
// 開「可自訂區塊」→ 原生領域頁 → 開「領域頁整頁可改」→ 預設版面跟原生一樣 →
// 1.「把領域頁的重點結論移到最上面，拿掉從這裡開始」（重排＋隱藏）：ui_slot_list 對到領域頁版面 → ui_slot_read → 預覽 → 套用 →
//   領域頁照新順序、出處筆記連結仍可點 →
// 2.「在領域頁最下面加一段提醒和常用連結」（加入）：預覽 → 套用 → 新卡片出現 →
// 復原上一版（回到第 1 句的版面）→ 關子旗標＝原生畫面（檔案還在）→ 再打開＝第 1 句的版面 → 回到預設＝原生畫面。
// 真模型的成功率要用 App 目前的模型實測，這裡只驗證流程。
import { expect, test, type Locator, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

const SLOTS_FLAG = '可自訂區塊（實驗）'
const PAGE_FLAG = '領域頁整頁可改（實驗）'
const PAGE_FILE = '.notegen/slots/domain-page.openui'
const SENTENCE_1 = '把領域頁的重點結論移到最上面，拿掉從這裡開始'
const SENTENCE_2 = '在領域頁最下面加一段提醒和常用連結'
const DEFAULT = 'root = DomainPage([DomainLinks(), Position(), StartHere(), Chapters(), KeyConclusions(), OpenQuestions(), CustomBlock()])'
const LAYOUT_1 = 'root = DomainPage([DomainLinks(), KeyConclusions(), Position(), Chapters(), OpenQuestions(), CustomBlock()])'
const LAYOUT_2 = 'root = DomainPage([DomainLinks(), KeyConclusions(), Position(), Chapters(), OpenQuestions(), CustomBlock(), Paragraph("先看重點結論，再回頭補待釐清。"), LinkList("常用", [Link("研究計畫", "Projects/Plan.md")])])'

const PARENT_ID = 'M-20261201-090000-ENGR'
const CHILD_ID = 'M-20261201-090100-DATA'
const NOTES = ['冪等寫入', '串流處理', '批次排程', '資料契約', '回填', '監控告警']
const knowledge = (index: number, title: string) =>
  `---\nid: N-20261201-0903${String(index).padStart(2, '0')}-NOTE\ntype: knowledge\ntitle: ${title}\n---\n# ${title}\n\n${title}的筆記。\n`
const FILES: Record<string, string> = {
  '20 領域/工程.md': ['---', `id: ${PARENT_ID}`, 'kind: domain', 'title: 工程', '---', '# 工程', '', '## ① 這個領域在回答什麼', '怎麼把東西可靠地做出來？', '', '## ③ 章節', ''].join('\n'),
  '20 領域/資料工程.md': [
    '---', `id: ${CHILD_ID}`, 'kind: domain', 'level: 2', `parent: ${PARENT_ID}`, 'title: 資料工程', '---', '# 資料工程', '',
    '上層：[[工程]]', '',
    '## ① 這個領域在回答什麼', '資料怎麼可靠地流到分析端？', '',
    '## ② 從這裡開始', '- [[冪等寫入]]', '- [[串流處理]]', '',
    '## ③ 章節', '',
    '### 怎麼重跑', '<!-- C-20261201-090200-RERN -->', ...NOTES.map(title => `- [[${title}]] ── ${title}跟重跑有關`), '',
    '## ④ 重點結論', '- 重跑一定要冪等（出處 [[冪等寫入]]）', '',
    '## ⑤ 待釐清', '- **未解**：串流要不要分區（來源：週會）', '',
  ].join('\n'),
  ...Object.fromEntries(NOTES.map((title, index) => [`30 筆記/${title}.md`, knowledge(index, title)])),
  'Projects/Plan.md': '# 研究計畫\n\n- [ ] 整理資料工程\n',
}
const NATIVE_HEADINGS = ['工程 › 資料工程', '定位問題', '從這裡開始', '章節', '怎麼重跑', '重點結論', '待釐清', '未解', '自訂區塊']
const LAYOUT_1_HEADINGS = ['工程 › 資料工程', '重點結論', '定位問題', '章節', '怎麼重跑', '待釐清', '未解', '自訂區塊']

interface ChatMessage { role?: string, content?: unknown }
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

type Step = (results: ReturnType<typeof toolMessage>[]) => ReturnType<typeof completion>
const SCRIPTS: Record<string, Step[]> = {
  [SENTENCE_1]: [
    () => call('ui_slot_list', { screen: '領域頁版面' }, 'call-1-list'),
    () => call('ui_slot_read', { slotId: 'domain-page' }, 'call-1-read'),
    () => call('ui_slot_propose_edit', { slotId: 'domain-page', source: LAYOUT_1, summary: '重點結論移到最上面，拿掉從這裡開始' }, 'call-1-propose'),
    results => completion({ content: results.at(-1)?.error ? '這次沒有改。' : '好，領域頁改好了。' }),
  ],
  [SENTENCE_2]: [
    () => call('ui_slot_read', { slotId: 'domain-page' }, 'call-2-read'),
    () => call('ui_slot_propose_edit', { slotId: 'domain-page', source: LAYOUT_2, summary: '最下面加一段提醒和常用連結' }, 'call-2-propose'),
    () => completion({ content: '加好了。' }),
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

async function setFlag(page: Page, name: string, key: string, on: boolean) {
  await page.getByRole('button', { name: '設定', exact: true }).click()
  const settings = page.getByRole('dialog', { name: '設定', exact: true })
  await settings.getByRole('tab', { name: '一般' }).click()
  const flag = settings.getByRole('switch', { name })
  await expect(flag).toBeChecked({ checked: !on })
  await flag.click()
  await expect(flag).toBeChecked({ checked: on })
  await expect.poll(() => mock.getStoreKey(key)).toBe(on)
  await page.keyboard.press('Escape')
  await expect(settings).toHaveCount(0)
}

const knowledgePage = (page: Page) => page.getByRole('region', { name: '知識', exact: true })

async function openDomain(page: Page) {
  await page.getByRole('navigation', { name: '主要導覽' }).getByRole('button', { name: /^知識/ }).click()
  const tree = knowledgePage(page).getByRole('navigation', { name: '領域清單' })
  // MOC 檔要等啟動後的重建同步進領域表，領域樹才會出現。
  await tree.getByRole('button', { name: /^資料工程/ }).click({ timeout: 15_000 })
  const article = knowledgePage(page).getByRole('article', { name: /資料工程/ })
  await expect(article.getByText('資料怎麼可靠地流到分析端？')).toBeVisible()
  return article
}

/** 領域頁的標題順序（區塊小標、章節、待釐清分組；只取第一行的名稱，去掉計數與章節標題裡的按鈕文字）。 */
async function headings(article: Locator) {
  return (await article.getByRole('heading').allInnerTexts()).map(heading => heading.split('\n')[0].replace(/\s*\d+$/, '').trim())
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

function slotFiles() {
  return mock.listVaultFiles({ includeHidden: true }).filter(path => path.startsWith('.notegen/slots/')).sort()
}

test.beforeEach(async ({ page }) => {
  pageErrors = []
  missingMessages = []
  page.on('pageerror', error => pageErrors.push(error.message))
  page.on('console', message => { if (/MISSING_MESSAGE/.test(message.text())) missingMessages.push(message.text()) })
  mock = await setupTauriMock(page)
  for (const [file, content] of Object.entries(FILES)) mock.writeVaultFile(file, content)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.join('; ')}`).toEqual([])
  expect(missingMessages).toEqual([])
})

test('領域頁整頁：預設跟原生一樣 → 夥伴重排並隱藏 → 預覽 → 套用 → 出處連結可點 → 加入 → 復原 → 關旗標原生 → 回到預設', async ({ page }) => {
  test.setTimeout(180_000)
  const results = scriptPartner()
  await page.goto('/core/main')
  await waitForMainBoot(page)

  // 原生畫面（只開可自訂區塊）：記下標題順序與全文
  await setFlag(page, SLOTS_FLAG, 'almanacUiSlotsV1', true)
  let article = await openDomain(page)
  await expect(article.getByRole('region', { name: '領域總覽自訂區塊' })).toBeVisible()
  expect(await headings(article)).toEqual(NATIVE_HEADINGS)
  // ALMNC-126：提示文字是非同步補上的，等它出現再記全文，兩邊比對才是同一個狀態。
  await expect(article.getByText('這一塊可以自訂', { exact: false })).toBeVisible()
  const nativeText = await article.innerText()

  // 開整頁子旗標：沒有頁面檔，預設版面跟原生一樣，也沒有版面按鈕
  await setFlag(page, PAGE_FLAG, 'almanacUiSlotsDomainPageV1', true)
  await expect(article.getByRole('region', { name: '領域總覽自訂區塊' })).toBeVisible()
  expect(await headings(article)).toEqual(NATIVE_HEADINGS)
  // ALMNC-126：切旗標後自訂區塊的提示文字是非同步補上的，CI 慢時立刻比對會少兩行；等到全文一致再往下。
  await expect.poll(() => article.innerText()).toBe(nativeText)
  await expect(article.getByRole('group', { name: '領域頁版面' })).toHaveCount(0)

  // 第 1 句：重排＋隱藏
  await say(page, SENTENCE_1)
  const panel = preview(page)
  await expect(panel).toBeVisible({ timeout: 20_000 })
  expect(results[0]?.data).toMatchObject({ match: 'matched', slot: { slotId: 'domain-page', kind: 'page' } })
  expect(results[1]?.data).toMatchObject({ isDefault: true, source: DEFAULT })
  await expect(panel.getByRole('heading', { name: '要改的區塊：領域頁版面' })).toBeVisible()
  const after = panel.getByRole('region', { name: '改後畫面' })
  expect((await after.getByRole('heading').allInnerTexts()).map(name => name.trim())).toEqual(['改後畫面', '相關領域', '重點結論', '定位問題', '章節', '待釐清', '領域總覽自訂區塊'])
  await expect(after.getByRole('region', { name: '從這裡開始' })).toHaveCount(0)
  await expect(panel.getByRole('list', { name: '文字差異' })).toContainText(`+ ${LAYOUT_1}`)
  // 按套用之前什麼都沒寫
  expect(slotFiles()).toEqual([])

  await panel.getByRole('button', { name: '套用' }).click()
  await expect(panel).toHaveCount(0)
  await expect.poll(() => headings(article)).toEqual(LAYOUT_1_HEADINGS)
  await expect(article.getByRole('heading', { name: '從這裡開始' })).toHaveCount(0)
  await expect(page.getByText('好，領域頁改好了。').first()).toBeVisible()
  expect(mock.readVaultFile(PAGE_FILE)).toContain(LAYOUT_1)
  const layoutControls = article.getByRole('group', { name: '領域頁版面' })
  await expect(layoutControls).toContainText('版面已自訂')
  // 只多了頁面檔與一份前一版（預設）
  expect(slotFiles()).toEqual([PAGE_FILE, expect.stringMatching(/^\.notegen\/slots\/history\/domain-page\/\d{8}T\d{9}Z-\d{3}\.openui$/)])

  // 原生互動照常：重點結論的出處筆記可以點開
  await article.getByRole('button', { name: '冪等寫入', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue('冪等寫入')
  article = await openDomain(page)
  await expect.poll(() => headings(article)).toEqual(LAYOUT_1_HEADINGS)

  // 第 2 句：加入
  await say(page, SENTENCE_2)
  await expect(preview(page)).toBeVisible({ timeout: 20_000 })
  await expect(preview(page).getByRole('region', { name: '改後畫面' })).toContainText('先看重點結論，再回頭補待釐清。')
  await expect(preview(page).getByRole('region', { name: '改後畫面' }).getByRole('link', { name: '研究計畫' })).toBeVisible()
  await preview(page).getByRole('button', { name: '套用' }).click()
  await expect(article.getByText('先看重點結論，再回頭補待釐清。')).toBeVisible()
  await expect(article.getByRole('link', { name: '研究計畫' })).toBeVisible()
  await expect(page.getByText('加好了。').first()).toBeVisible()
  expect(slotFiles().filter(path => path.startsWith('.notegen/slots/history/domain-page/'))).toHaveLength(2)

  // 復原上一版：回到第 1 句的版面
  await layoutControls.getByRole('button', { name: '復原上一版' }).click()
  await expect(article.getByText('先看重點結論，再回頭補待釐清。')).toHaveCount(0)
  await expect.poll(() => headings(article)).toEqual(LAYOUT_1_HEADINGS)
  expect(mock.readVaultFile(PAGE_FILE)).toContain(LAYOUT_1)

  // 關子旗標：原生畫面（頁面檔還在，沒有版面按鈕）；再打開又是第 1 句的版面
  await setFlag(page, PAGE_FLAG, 'almanacUiSlotsDomainPageV1', false)
  await expect.poll(() => headings(article)).toEqual(NATIVE_HEADINGS)
  await expect(article.getByRole('group', { name: '領域頁版面' })).toHaveCount(0)
  expect(mock.readVaultFile(PAGE_FILE)).toContain(LAYOUT_1)
  await setFlag(page, PAGE_FLAG, 'almanacUiSlotsDomainPageV1', true)
  await expect.poll(() => headings(article)).toEqual(LAYOUT_1_HEADINGS)

  // 回到預設：原生順序，頁面檔拿掉，留著版本可以再復原
  await layoutControls.getByRole('button', { name: '回到預設' }).click()
  await expect.poll(() => slotFiles().includes(PAGE_FILE)).toBe(false)
  await expect.poll(() => headings(article)).toEqual(NATIVE_HEADINGS)
  await expect(layoutControls.getByRole('button', { name: '復原上一版' })).toBeVisible()
  await expect(layoutControls).not.toContainText('版面已自訂')

  // 關掉可自訂區塊（總開關）：子旗標開著也是原生畫面，沒有自訂區塊
  await setFlag(page, SLOTS_FLAG, 'almanacUiSlotsV1', false)
  await expect(article.getByRole('region', { name: '領域總覽自訂區塊' })).toHaveCount(0)
  await expect(article.getByRole('group', { name: '領域頁版面' })).toHaveCount(0)
  expect(await headings(article)).toEqual(NATIVE_HEADINGS.slice(0, -1))
})
