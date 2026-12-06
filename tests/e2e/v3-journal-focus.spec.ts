// Fork（almanac ALMNC-111.4）：Classic 今天頁的四項功能搬到 V3 日誌頁。
// - 看今天的日誌時，編輯區上方有「今日焦點」面板：唯一要務、三件 MIT（顯示完成狀態）、早晨啟動／整日復盤、帶入昨天未完成的任務，
//   全部寫進今天的日誌；看其他日期時面板不出現。
// - 月曆下方的「本週足跡」可收合。
// - 瀏覽器端時鐘固定在 2026-11-18（週三）10:00；日誌用預設資料夾與檔名格式（src/lib/daily/format.ts）。
// - fsWatch：App 寫入後靠檔案監看事件更新筆記庫索引，面板才會重讀今天的日誌。
import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

let mock: TauriMockController
let pageErrors: Error[] = []

const NOW = new Date(2026, 10, 18, 10, 0, 0)
const DAILY = '20 Journal/21 Daily'
const path = (key: string) => `${DAILY}/${key}.md`
const TODAY = path('20261118')
const YESTERDAY = path('20261117')

test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', error => { pageErrors.push(error) })
  mock = await setupTauriMock(page, { fsWatch: true })
  const offset = NOW.getTime() - Date.now()
  await page.addInitScript((ms: number) => {
    window.localStorage.setItem('__e2e_clock_offset_ms', String(ms))
  }, offset)
  mock.writeVaultFile(TODAY, [
    '# 2026-11-18',
    '',
    '### 唯一要務',
    '- ',
    '',
    '### 三件 MIT',
    '- [x] 🔴 回覆 V3 同步',
    '- ',
    '',
    '## 捕捉軌',
    '週三的紀錄。',
    '',
  ].join('\n'))
  mock.writeVaultFile(YESTERDAY, '# 2026-11-17\n\n- [ ] 審查 PR\n- [ ] 整理發票\n- [x] 回信\n')
  mock.writeVaultFile(path('20261116'), '# 2026-11-16\n\n週一的紀錄。\n')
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

test('看今天的日誌：設定唯一要務與 MIT，寫進今天的日誌，MIT 顯示完成狀態', async ({ page }) => {
  await openJournal(page)
  await expect(page.getByText('週三的紀錄。')).toBeVisible()
  const panel = page.getByRole('region', { name: '今日焦點' })
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('textbox', { name: '第 1 件 MIT' })).toHaveValue('回覆 V3 同步')
  await expect(panel.getByRole('img', { name: '第 1 件 MIT 已完成' })).toBeVisible()
  await expect(panel.getByRole('group', { name: '三件 MIT · 完成 1 / 1' })).toBeVisible()

  const one = panel.getByRole('textbox', { name: '唯一要務' })
  await one.fill('交出 V3 日誌焦點')
  await one.press('Enter')
  await expect.poll(() => mock.readVaultFile(TODAY), { timeout: 15_000 }).toContain('### 唯一要務\n- [ ] 交出 V3 日誌焦點\n')

  const second = panel.getByRole('textbox', { name: '第 2 件 MIT' })
  await second.fill('寫 E2E')
  await second.press('Tab')
  await expect.poll(() => mock.readVaultFile(TODAY), { timeout: 15_000 }).toContain('- [x] 🔴 回覆 V3 同步\n- [ ] 寫 E2E\n')
  await expect(panel.getByRole('img', { name: '第 2 件 MIT 未完成' })).toBeVisible()
  await expect(panel.getByRole('group', { name: '三件 MIT · 完成 1 / 2' })).toBeVisible()

  // 原本的內容都還在
  const saved = mock.readVaultFile(TODAY)
  expect(saved).toContain('週三的紀錄。')
  expect(saved).toContain('## 捕捉軌')
})

test('早晨啟動與整日復盤寫進今天的日誌，打過的按鈕停用', async ({ page }) => {
  await openJournal(page)
  const panel = page.getByRole('region', { name: '今日焦點' })
  await panel.getByRole('button', { name: '早晨啟動', exact: true }).click()
  await expect.poll(() => mock.readVaultFile(TODAY), { timeout: 15_000 }).toMatch(/^morning:: done$/m)
  await expect(panel.getByRole('button', { name: '早晨啟動 · 已完成' })).toBeDisabled()

  await panel.getByRole('button', { name: '整日復盤', exact: true }).click()
  await expect.poll(() => mock.readVaultFile(TODAY), { timeout: 15_000 }).toMatch(/^reviewed:: done$/m)
  await expect(panel.getByRole('button', { name: '整日復盤 · 已完成' })).toBeDisabled()
})

test('昨天有未完成任務時提示，按「帶入今天」移到今天的日誌，昨天原處留連結', async ({ page }) => {
  await openJournal(page)
  const panel = page.getByRole('region', { name: '今日焦點' })
  await expect(panel.getByText('昨天有 2 項未完成')).toBeVisible()
  await panel.getByRole('button', { name: '帶入今天' }).click()

  await expect.poll(() => mock.readVaultFile(TODAY), { timeout: 15_000 }).toContain('- [ ] 審查 PR')
  expect(mock.readVaultFile(TODAY)).toContain('- [ ] 整理發票')
  const yesterday = mock.readVaultFile(YESTERDAY)
  expect(yesterday).toContain('- 審查 PR → [[20261118]]')
  expect(yesterday).toContain('- 整理發票 → [[20261118]]')
  expect(yesterday).toContain('- [x] 回信')
  await expect(panel.getByText(/昨天有 \d+ 項未完成/)).toBeHidden()
})

test('看其他日期的日誌時不顯示焦點面板，回到今天再出現', async ({ page }) => {
  const journal = await openJournal(page)
  await expect(page.getByRole('region', { name: '今日焦點' })).toBeVisible()

  await journal.getByRole('list', { name: '日誌清單' }).getByRole('button', { name: /^11月16日 · 週一/ }).click()
  await expect(page.getByText('週一的紀錄。')).toBeVisible()
  await expect(page.getByRole('region', { name: '今日焦點' })).toBeHidden()

  await journal.getByRole('list', { name: '日誌清單' }).getByRole('button', { name: /^11月18日 · 週三/ }).click()
  await expect(page.getByText('週三的紀錄。')).toBeVisible()
  await expect(page.getByRole('region', { name: '今日焦點' })).toBeVisible()
})

test('月曆下方的本週足跡可收合，重開日誌頁仍維持收合', async ({ page }) => {
  const journal = await openJournal(page)
  const toggle = journal.getByRole('button', { name: '本週足跡' })
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(journal.getByRole('img', { name: /^寫下 \d+ · 修改 \d+ · 重讀 \d+$/ })).toBeVisible()

  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(journal.getByRole('img', { name: /^寫下 / })).toBeHidden()

  await journal.getByRole('button', { name: '關閉日誌' }).click()
  await expect(journal).toBeHidden()
  const reopened = await openJournal(page)
  await expect(reopened.getByRole('button', { name: '本週足跡' })).toHaveAttribute('aria-expanded', 'false')
})
