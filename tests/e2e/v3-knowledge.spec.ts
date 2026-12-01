// Fork（almanac ALMNC-119.5）：主導覽「知識」頁。領域來自筆記庫裡的 MOC 檔（App 啟動後由 MocRebuildService 同步進領域表），
// 左欄是兩層的領域樹＋未歸屬，右側是選中領域的 MOC；「新領域」與未歸屬的「新增領域」都走探索流程。
import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

let mock: TauriMockController
let pageErrors: Error[]
let missingMessages: string[]

const PARENT_ID = 'M-20261201-090000-ENGR'
const CHILD_ID = 'M-20261201-090100-DATA'

const knowledge = (id: string, title: string, body: string) =>
  `---\nid: ${id}\ntype: knowledge\ntitle: ${title}\n---\n# ${title}\n\n${body}\n`

const FILES: Record<string, string> = {
  '20 領域/工程.md': [
    '---', `id: ${PARENT_ID}`, 'kind: domain', 'title: 工程', '---', '# 工程', '',
    '## ① 這個領域在回答什麼', '怎麼把東西可靠地做出來？', '',
    '## ③ 章節', '',
  ].join('\n'),
  '20 領域/資料工程.md': [
    '---', `id: ${CHILD_ID}`, 'kind: domain', 'level: 2', `parent: ${PARENT_ID}`, 'title: 資料工程', '---', '# 資料工程', '',
    '上層：[[工程]]', '',
    '## ① 這個領域在回答什麼', '資料怎麼可靠地流到分析端？', '',
    '## ③ 章節', '',
    '### 怎麼重跑', '<!-- C-20261201-090200-RERN -->', '- [[冪等寫入]] ── 重跑的前提', '- [[串流處理]] ── 串流也要能重跑', '',
  ].join('\n'),
  '30 筆記/冪等寫入.md': knowledge('N-20261201-090300-IDEM', '冪等寫入', '重跑不會重複寫入。'),
  '30 筆記/串流處理.md': knowledge('N-20261201-090400-STRM', '串流處理', '資料一筆一筆即時處理。'),
  '30 筆記/番茄鐘.md': knowledge('N-20261201-090500-POMO', '番茄鐘', '25 分鐘專心，5 分鐘休息。'),
}

test.beforeEach(async ({ page }) => {
  pageErrors = []
  missingMessages = []
  page.on('pageerror', error => pageErrors.push(error))
  page.on('console', message => { if (/MISSING_MESSAGE/.test(message.text())) missingMessages.push(message.text()) })
  mock = await setupTauriMock(page)
  for (const [file, content] of Object.entries(FILES)) mock.writeVaultFile(file, content)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toEqual([])
  expect(missingMessages).toEqual([])
})

const knowledgePage = (page: Page) => page.getByRole('region', { name: '知識', exact: true })
const domainTree = (page: Page) => knowledgePage(page).getByRole('navigation', { name: '領域清單' })

async function openKnowledge(page: Page) {
  await page.getByRole('navigation', { name: '主要導覽' }).getByRole('button', { name: /^知識/ }).click()
  await expect(knowledgePage(page).getByRole('heading', { level: 1, name: '知識' })).toBeVisible()
  // MOC 檔要等啟動後的重建（去抖動 1.5 秒）同步進領域表，領域樹才會出現。
  await expect(domainTree(page).getByRole('button', { name: /^資料工程/ })).toBeVisible({ timeout: 15_000 })
}

test('領域樹兩層：子領域收在上層底下，最後是未歸屬', async ({ page }) => {
  await page.goto('/core/main')
  await waitForMainBoot(page)
  await openKnowledge(page)

  const tree = domainTree(page)
  const names = (await tree.getByRole('button').allInnerTexts()).map(text => text.replace(/\s*\d+\s*$/, '').trim())
  expect(names).toEqual(['工程', '資料工程', '未歸屬'])
  // 第一個含「資料工程」的清單項目是上層「工程」那一組：子領域巢在上層的清單項目裡。
  const group = tree.getByRole('list', { name: '領域' }).getByRole('listitem').filter({ has: page.getByRole('button', { name: /^資料工程/ }) }).first()
  await expect(group.getByRole('button', { name: /^工程/ })).toBeVisible()
  await expect(knowledgePage(page).getByText('從左邊選一個領域，打開它的 MOC。')).toBeVisible()
})

test('點領域打開它的 MOC，從 MOC 打開知識筆記', async ({ page }) => {
  await page.goto('/core/main')
  await waitForMainBoot(page)
  await openKnowledge(page)

  const row = domainTree(page).getByRole('button', { name: /^資料工程/ })
  await row.click()
  await expect(row).toHaveAttribute('aria-current', 'true')
  const moc = knowledgePage(page).getByRole('article', { name: /資料工程/ })
  await expect(moc.getByText('資料怎麼可靠地流到分析端？')).toBeVisible()
  await expect(moc.getByRole('heading', { name: /怎麼重跑/ })).toBeVisible()

  // 頁首的上層領域可以直接切過去。
  await moc.getByRole('button', { name: '工程', exact: true }).click()
  await expect(knowledgePage(page).getByRole('article', { name: '工程' }).getByText('怎麼把東西可靠地做出來？')).toBeVisible()
  await domainTree(page).getByRole('button', { name: /^資料工程/ }).click()

  await moc.getByRole('button', { name: '打開筆記「冪等寫入」' }).click()
  await expect(knowledgePage(page)).toBeHidden()
  await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue('冪等寫入')
})

test('未歸屬清單列出沒進任何領域的知識筆記，選了可以新增領域', async ({ page }) => {
  await page.goto('/core/main')
  await waitForMainBoot(page)
  await openKnowledge(page)

  const item = domainTree(page).getByRole('button', { name: /^未歸屬/ })
  await expect(item).toHaveText(/未歸屬\s*1/)
  await item.click()
  await expect(item).toHaveAttribute('aria-current', 'true')
  const list = knowledgePage(page).getByRole('region', { name: '未歸屬' })
  await expect(list.getByRole('button', { name: '打開筆記「番茄鐘」' })).toBeVisible()
  await expect(list.getByRole('button', { name: '打開筆記「冪等寫入」' })).toHaveCount(0)

  const create = list.getByRole('button', { name: '新增領域' })
  await expect(create).toBeDisabled()
  await list.getByRole('checkbox', { name: '選取「番茄鐘」' }).check()
  await expect(create).toBeEnabled()
  await create.click()
  // 探索開始：指揮官起草領域藍圖（沒有模型時起草失敗也會說），兩種都是藍圖的提示。
  await expect(page.getByText(/領域藍圖/).first()).toBeVisible()
})

test('頁首「新領域」打開探索：先問想探索的主題', async ({ page }) => {
  await page.goto('/core/main')
  await waitForMainBoot(page)
  await openKnowledge(page)

  await knowledgePage(page).getByRole('button', { name: '新領域' }).click()
  const dialog = page.getByRole('dialog', { name: '探索主題' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('textbox', { name: '想探索什麼主題？' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: '起草藍圖' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
})
