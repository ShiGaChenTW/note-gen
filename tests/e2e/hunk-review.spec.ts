// Fork（almanac ALMNC-122.11）：提案逐段審核與退回。
// 一張改到兩段的提案只接受第一段 → 筆記只改那一段；接著按 toast 的「復原 Z」退回 → 筆記回到原文。
// 提案照右側欄指揮官的檔案變更形狀（Proposal.change，note_update_file）預先放進 store.json 的 collectItems：
// 產生提案要真的模型，這裡只驗審核、寫入與退回（同 overview.spec.ts 預先放秘書提案的做法）。
import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

let mock: TauriMockController
let pageErrors: Error[] = []

const NOTE_PATH = '知識/步行與健康.md'
// 筆記帶好編號：V3 筆記沒有編號時，掃描補號（ALMNC-69.5）會在開 App 或檔案變動後 1.5 秒補上 id，
// 時間點和接受、復原互相競爭（補號比接受早＝提案衝突；復原後又補回 id）。編號被補號時的復原另有單元測試（src/lib/ops/undo-id-scan.test.ts）。
const BEFORE = '---\nid: N-20261101-090000-A7K2\ntype: knowledge\ntitle: 步行與健康\n---\n# 步行與健康\n\n每天走路有助於心血管健康，\n一般建議至少一萬步。\n\n## 相關\n- [[運動]]\n'
// 兩段改動：第 1 段改寫一行（需你確認），第 2 段在「相關」最後補一則連結。
const AFTER = BEFORE.replace('一般建議至少一萬步。', '7,000 步後效益趨緩。').replace('- [[運動]]\n', '- [[運動]]\n- [[健康]]\n')
const FIRST_ONLY = BEFORE.replace('一般建議至少一萬步。', '7,000 步後效益趨緩。')

function seedProposal() {
  mock.setStoreKey('collectItems', [{
    id: 'e2e-hunks',
    input: { kind: 'text', text: '' },
    createdAt: Date.now(),
    state: 'ready',
    proposals: [{
      id: '1',
      kind: 'note',
      title: '步行與健康',
      body: '',
      due: '',
      time: '',
      tags: [],
      card: { label: 'note', verb: 'modify' },
      drafter: { role: 'commander' },
      change: {
        toolName: 'note_update_file',
        args: { filePath: NOTE_PATH, content: AFTER },
        kind: 'update',
        path: NOTE_PATH,
        content: AFTER,
        baseContent: BEFORE,
        summary: '補上新研究與相關連結',
      },
      status: 'wait',
    }],
  }])
}

async function openWorkbenchCard(page: Page) {
  await page.getByRole('navigation', { name: '主要導覽' }).getByRole('button', { name: /^工作台/ }).click()
  const workbench = page.getByRole('region', { name: '工作台' })
  await expect(workbench).toBeVisible()
  const card = workbench.getByTestId('review-card').filter({ hasText: '步行與健康' })
  await expect(card).toBeVisible({ timeout: 20_000 })
  // 改寫既有的一行：收合列標「需你確認」
  await expect(card.getByTestId('card-risk-badge')).toHaveText('需你確認')
  const toggle = card.locator('[data-card-toggle]')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  return card
}

test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', error => {
    pageErrors.push(error)
  })
  mock = await setupTauriMock(page)
  // 正式版的 Tauri 會在每個視窗定義 window.isTauri = true（tauri crate src/manager/webview.rs 的初始化腳本），tauri-mock 沒有。
  // 少了它 App 會走「瀏覽器預覽」分支：工作台接受後不讀操作紀錄（lib/workbench/actions.ts batchRecords），檔案變更提案沒有「復原」可用。
  // 這個 spec 驗的是正式版的退回，所以只在這裡補上（不改 tauri-mock，避免影響其他 spec）。
  await page.addInitScript(() => { Object.defineProperty(window, 'isTauri', { value: true }) })
  mock.writeVaultFile(NOTE_PATH, BEFORE)
  seedProposal()
  await page.goto('/core/main')
  await waitForMainBoot(page)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toHaveLength(0)
})

test('改到兩段的提案只接受一段：筆記只改那一段；按「復原」退回後回到原文', async ({ page }) => {
  const card = await openWorkbenchCard(page)

  // 逐段列出，預設全部接受，主要按鈕寫「接受 2 段」
  const hunks = card.getByTestId('card-hunk')
  await expect(hunks).toHaveCount(2)
  await expect(hunks.nth(0)).toContainText('7,000 步後效益趨緩。')
  await expect(hunks.nth(1)).toContainText('- [[健康]]')
  await expect(card.getByRole('button', { name: /^接受 2 段/ })).toBeVisible()
  await expect(card.getByTestId('card-restore-note')).toContainText('還原點')

  // 略過第 2 段 → 按鈕改成「接受 1 段」
  await hunks.nth(1).getByRole('button', { name: '略過', exact: true }).click()
  await expect(hunks.nth(1)).toHaveAttribute('data-accepted', 'false')
  const accept = card.getByRole('button', { name: /^接受 1 段/ })
  await expect(accept).toBeVisible()
  await accept.click()

  // 只寫入第 1 段；第 2 段（補連結）維持原文
  await expect(page.getByText(/已接受「.+」的 1／2 段/)).toBeVisible()
  await expect.poll(() => mock.readVaultFile(NOTE_PATH)).toBe(FIRST_ONLY)
  await expect(card).toHaveCount(0)

  // 套用後退回：toast 的「復原 Z」→ 筆記回到原文
  await page.getByRole('button', { name: '復原 Z' }).click()
  // 復原後的提示文案各處不同，以筆記內容為準
  await expect.poll(() => mock.readVaultFile(NOTE_PATH)).toBe(BEFORE)
})

test('全部略過時主要按鈕改成「略過整張」，按下去不寫入筆記', async ({ page }) => {
  const card = await openWorkbenchCard(page)
  const hunks = card.getByTestId('card-hunk')
  await expect(hunks).toHaveCount(2)
  await hunks.nth(0).getByRole('button', { name: '略過', exact: true }).click()
  await hunks.nth(1).getByRole('button', { name: '略過', exact: true }).click()
  const skipAll = card.getByRole('button', { name: /^略過整張/ })
  await expect(skipAll).toBeVisible()
  await skipAll.click()
  await expect(card).toHaveCount(0)
  expect(mock.readVaultFile(NOTE_PATH)).toBe(BEFORE)
})
