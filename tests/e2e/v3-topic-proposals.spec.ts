// Fork（almanac ALMNC-124）：夥伴找出未歸類主題，以提案建議新領域。
// 走 App 真的流程：筆記庫有 3 篇談咖啡、沒歸進任何領域的知識筆記（＋1 篇不相干的）→ ⌘K「找未歸屬筆記的主題」→
// 工作台出現領域藍圖卡（掃描不寫任何檔）→ 接受 → 新 MOC 正式收錄這 3 篇；
// 另一條：放棄 → 再掃一次，同一批筆記（內容沒變）不再出現。
// 嵌入模型沒設定＝走關鍵詞相近度（fixture 與 src/lib/moc/topic-discovery.test.ts 同一組）；主題名稱由 mock 模型回固定 JSON。
import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

const COMMAND = '找未歸屬筆記的主題'
const TOPIC = '咖啡沖煮'
const COFFEE = [
  { file: '30 筆記/手沖.md', title: '手沖咖啡', text: '咖啡豆 研磨 水溫 咖啡 沖煮' },
  { file: '30 筆記/濃縮.md', title: '濃縮咖啡', text: '咖啡 萃取 研磨 壓力 咖啡豆' },
  { file: '30 筆記/冷萃.md', title: '冷萃咖啡', text: '咖啡豆 冷水 浸泡 咖啡 研磨' },
]
const knowledge = (index: number, title: string, tag: string, text: string) =>
  `---\nid: N-20261205-0900${String(index).padStart(2, '0')}-NOTE\ntype: knowledge\ntitle: ${title}\ntags: [${tag}]\n---\n# ${title}\n\n${text}\n`
const FILES: Record<string, string> = {
  ...Object.fromEntries(COFFEE.map((note, index) => [note.file, knowledge(index, note.title, 'coffee', note.text)])),
  '30 筆記/報稅.md': knowledge(9, '報稅', 'tax', '所得 扣除額 申報'),
}

let mock: TauriMockController
let pageErrors: string[] = []
let missingMessages: string[] = []
let namingCalls = 0

function completion(content: string) {
  return { id: 'e2e', object: 'chat.completion', created: 0, model: 'e2e-chat', choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } }
}

/** 命名提示詞回固定名稱；其他呼叫回 OK。 */
function installModel() {
  mock.setAiHandler(req => {
    if (req.path === '/models') return { object: 'list', data: [{ id: 'e2e-chat', object: 'model', created: 0, owned_by: 'e2e' }] }
    if (JSON.stringify(req.body ?? '').includes('替每一組取一個簡短的領域名稱')) {
      namingCalls += 1
      return completion(JSON.stringify([TOPIC]))
    }
    return completion('OK')
  })
}

const mainNav = (page: Page) => page.getByRole('navigation', { name: '主要導覽' })
const workbench = (page: Page) => page.getByRole('region', { name: '工作台' })
/** 主題發現的提案卡（key＝topic:<指紋>）；同一批筆記也會有既有的「成立領域」卡，用 key 分開。 */
const topicCards = (page: Page) => workbench(page).locator('[data-testid="review-card"][data-card^="topic:"]')

async function scanFromPalette(page: Page) {
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill(COMMAND)
  await page.getByRole('option', { name: COMMAND, exact: true }).click()
}

/** 等掃描結束的提示：成功或失敗先出現哪個；失敗時直接帶出錯誤原因（失敗提示幾秒後會消失，不能等逾時才看）。 */
async function expectScanResult(page: Page, text: string | RegExp) {
  const result = page.getByText(text)
  const failed = page.getByText(/主題掃描失敗/)
  await expect(result.or(failed).first()).toBeVisible({ timeout: 20_000 })
  if (await failed.count()) throw new Error(`topic scan failed: ${await failed.first().innerText()}`)
  await expect(result).toBeVisible()
}

async function openReview(page: Page) {
  await mainNav(page).getByRole('button', { name: /^工作台/ }).click()
  await workbench(page).getByRole('tab', { name: /審核/ }).click()
}

async function expandTopicCard(page: Page) {
  const card = topicCards(page).first()
  const toggle = card.locator('[data-card-toggle]')
  await expect(toggle).toBeVisible({ timeout: 20_000 })
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  return card
}

/** 筆記庫裡的領域 MOC 檔（kind: domain）。 */
const mocFiles = () => mock.listVaultFiles().filter(name => name.endsWith('.md') && /\nkind: domain\n/.test(mock.readVaultFile(name)))

test.beforeEach(async ({ page }) => {
  pageErrors = []
  missingMessages = []
  namingCalls = 0
  page.on('pageerror', error => pageErrors.push(error.message))
  page.on('console', message => { if (/MISSING_MESSAGE/.test(message.text())) missingMessages.push(message.text()) })
  mock = await setupTauriMock(page)
  for (const [file, content] of Object.entries(FILES)) mock.writeVaultFile(file, content)
  installModel()
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.join('; ')}`).toEqual([])
  expect(missingMessages).toEqual([])
})

test('⌘K 掃描 → 工作台出現新增領域提案（掃描不寫檔）→ 接受 → 新 MOC 收錄 3 篇', async ({ page }) => {
  await page.goto('/core/main')
  await waitForMainBoot(page)
  const before = mock.listVaultFiles().sort()

  await scanFromPalette(page)
  await expectScanResult(page, '找到 1 個主題，已放到工作台')
  expect(namingCalls).toBe(1)
  // 只產生提案：沒有 Wiki/ 資料夾、沒有新檔、既有筆記一字未改。
  expect(mock.listVaultFiles().sort()).toEqual(before)
  expect(mock.listVaultFiles().some(name => name.startsWith('Wiki/'))).toBe(false)
  for (const [file, content] of Object.entries(FILES)) expect(mock.readVaultFile(file)).toBe(content)

  await openReview(page)
  await expect(topicCards(page)).toHaveCount(1)
  const card = await expandTopicCard(page)
  await expect(card).toContainText(`領域藍圖 · ${TOPIC}`)
  await expect(card).toContainText(`建議新增領域「${TOPIC}」，收進這 3 篇還沒歸屬的筆記`)
  // 每篇附標題與一句理由；不相干的那篇不在裡面。
  for (const note of COFFEE) await expect(card).toContainText(note.title)
  await expect(card).toContainText('和其他幾篇都提到')
  await expect(card).not.toContainText('報稅')

  await card.getByRole('button', { name: /^接受/ }).click()
  await expect(topicCards(page)).toHaveCount(0)

  // 接受後才寫入：新 MOC 正式收錄這 3 篇。
  await expect.poll(() => mocFiles().length, { timeout: 20_000 }).toBe(1)
  const moc = mock.readVaultFile(mocFiles()[0])
  expect(moc).toContain(TOPIC)
  // 連結可能寫檔名或帶資料夾的路徑（同名時），兩種都算收錄。
  const linked = (name: string) => new RegExp(`\\[\\[(?:[^\\]]*/)?${name}(?:\\||\\]\\])`).test(moc)
  for (const note of COFFEE) expect(linked(note.file.split('/').pop()!.replace(/\.md$/, ''))).toBe(true)
  expect(linked('報稅')).toBe(false)
})

test('放棄後再掃一次，同一批筆記的建議不再出現', async ({ page }) => {
  await page.goto('/core/main')
  await waitForMainBoot(page)

  await scanFromPalette(page)
  await expectScanResult(page, '找到 1 個主題，已放到工作台')
  await openReview(page)
  const card = await expandTopicCard(page)
  await card.getByRole('button', { name: /^放棄/ }).click()
  await expect(topicCards(page)).toHaveCount(0)

  await scanFromPalette(page)
  await expectScanResult(page, /沒有找到新的主題/)
  await expect(topicCards(page)).toHaveCount(0)
  expect(mocFiles()).toEqual([])
})
