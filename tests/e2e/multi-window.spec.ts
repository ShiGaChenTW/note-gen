// Fork（almanac ALMNC-122.12）：在新視窗打開提案或筆記（示意稿標註 11）。
// tauri-mock 只有一個頁面，不會真的開視窗：這裡把 IPC 包一層，記下開窗（plugin:webview|create_webview_window）與聚焦
// （plugin:window|show／unminimize／set_focus）的參數，並讓 plugin:window|get_all_windows 回傳「已經開過的視窗」，
// 驗證：按鈕與 ⌘↩ 用由目標推導的 label 開窗、同一目標再開一次走聚焦不開第二個、提案視窗的接受交回主視窗執行。
// 真正的多視窗行為（關窗、主視窗隱藏、背景服務只跑一份）在原生手動驗證清單。
import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

let mock: TauriMockController
let pageErrors: Error[] = []

interface WindowCall { cmd: string, label?: string, url?: string }

const NOTE = 'E2E 多視窗筆記.md'

/** 包住 __TAURI_INTERNALS__.invoke（要在 setupTauriMock 之後註冊，init script 照註冊順序執行）。 */
async function recordWindowCalls(page: Page) {
  await page.addInitScript(() => {
    const target = window as unknown as {
      __TAURI_INTERNALS__: { invoke: (cmd: string, args?: Record<string, unknown>, options?: unknown) => Promise<unknown> }
      __e2eWindowCalls: Array<{ cmd: string, label?: string, url?: string }>
    }
    const internals = target.__TAURI_INTERNALS__
    const original = internals.invoke
    const openLabels = new Set<string>()
    target.__e2eWindowCalls = []
    internals.invoke = async (cmd, args, options) => {
      if (cmd === 'plugin:webview|create_webview_window') {
        const windowOptions = (args?.options ?? {}) as { label?: string, url?: string }
        target.__e2eWindowCalls.push({ cmd, label: windowOptions.label, url: windowOptions.url })
        if (windowOptions.label) openLabels.add(windowOptions.label)
        return null
      }
      if (cmd === 'plugin:window|get_all_windows') return ['main', ...openLabels]
      if (cmd === 'plugin:window|show' || cmd === 'plugin:window|unminimize' || cmd === 'plugin:window|set_focus') {
        target.__e2eWindowCalls.push({ cmd, label: typeof args?.label === 'string' ? args.label : undefined })
        return null
      }
      return original(cmd, args, options)
    }
  })
}

async function windowCalls(page: Page): Promise<WindowCall[]> {
  return page.evaluate(() => (window as unknown as { __e2eWindowCalls: WindowCall[] }).__e2eWindowCalls)
}

async function creates(page: Page) {
  return (await windowCalls(page)).filter(call => call.cmd === 'plugin:webview|create_webview_window')
}

/** 開窗的 promise 等 tauri://created；mock 不會自己送，等記到開窗後補送。 */
async function confirmCreated(page: Page, count: number) {
  await expect.poll(async () => (await creates(page)).length).toBe(count)
  await mock.emitEvent(page, 'tauri://created')
}

async function openPalette(page: Page) {
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog', { name: '命令面板' })
  await expect(palette).toBeVisible()
  return palette
}

async function addSourceAndWaitForProposal(page: Page, text: string) {
  await page.getByRole('button', { name: '新增', exact: true }).first().click()
  await page.getByRole('menuitem', { name: /新增資料源/ }).click()
  const dialog = page.getByRole('dialog', { name: '新增資料源' })
  await dialog.getByRole('textbox').fill(text)
  await dialog.getByRole('button', { name: /儲存文字/ }).click()
  const workbench = page.getByRole('region', { name: '工作台' })
  const reviewTab = workbench.getByRole('tab', { name: /^審核\s*\d+/ })
  await expect(reviewTab).toBeVisible({ timeout: 20_000 })
  // 新增資料源後工作台停在「資料源」分頁，切到審核
  await reviewTab.click()
  return workbench
}

test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', error => {
    pageErrors.push(error)
  })
  mock = await setupTauriMock(page)
  mock.writeVaultFile(NOTE, '# E2E 多視窗筆記\n\n在新視窗打開這篇。\n')
  await recordWindowCalls(page)
  await page.goto('/core/main')
  await waitForMainBoot(page)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toHaveLength(0)
})

test('提案詳情的「在新視窗打開」：label 由提案推導，再按一次聚焦同一個視窗', async ({ page }) => {
  const workbench = await addSourceAndWaitForProposal(page, 'E2E 新視窗提案\n審核時想跟原筆記並排看。')
  const card = workbench.getByTestId('review-card').filter({ hasText: 'E2E 新視窗提案' })
  await card.getByRole('button', { name: /E2E 新視窗提案/ }).click()
  const open = card.getByRole('button', { name: '在新視窗打開' })
  await expect(open).toBeVisible()

  await open.click()
  await confirmCreated(page, 1)
  const [created] = await creates(page)
  expect(created.label).toMatch(/^proposal-[A-Za-z0-9_-]+-[0-9a-f]{8}$/)
  expect(created.url).toBe(`/proposal-window?label=${encodeURIComponent(created.label!)}`)
  // 快照存進 store，提案視窗從這裡讀
  expect(mock.getStoreKey<{ card: { title: string } }>(created.label!, 'proposal-windows.json')?.card.title).toContain('E2E 新視窗提案')

  // 同一張提案再按一次：不開第二個，聚焦既有的
  await open.click()
  await expect.poll(async () => (await windowCalls(page)).filter(call => call.cmd === 'plugin:window|set_focus').map(call => call.label)).toEqual([created.label])
  expect(await creates(page)).toHaveLength(1)
})

test('提案視窗按接受：交回主視窗用工作台的動作執行，卡片離開工作台', async ({ page }) => {
  const workbench = await addSourceAndWaitForProposal(page, 'E2E 視窗接受提案\n在提案視窗按接受。')
  const card = workbench.getByTestId('review-card').filter({ hasText: 'E2E 視窗接受提案' })
  const key = await card.getAttribute('data-card')
  expect(key).toBeTruthy()

  // 模擬提案視窗送來的要求（mock 只有一個頁面，emit_to 會在同一頁派送）
  await mock.emitEvent(page, 'proposal-window:decide', { label: 'proposal-e2e', key, action: 'accept' })
  await expect(card).toHaveCount(0, { timeout: 15_000 })
  await expect(page.getByText(/已接受「.*E2E 視窗接受提案.*」/)).toBeVisible()

  // 同一張提案再送一次（已經處理掉）：不重複寫入，工作台維持空的
  await mock.emitEvent(page, 'proposal-window:decide', { label: 'proposal-e2e', key, action: 'accept' })
  await expect(workbench.getByTestId('review-card').filter({ hasText: 'E2E 視窗接受提案' })).toHaveCount(0)
})

test('⌘K 選中筆記按 ⌘↩：開獨立編輯視窗，再按一次聚焦同一個視窗', async ({ page }) => {
  const openNoteInWindow = async () => {
    const palette = await openPalette(page)
    await palette.getByRole('combobox').fill('E2E 多視窗筆記')
    const option = palette.getByRole('group', { name: '筆記', exact: true }).getByRole('option', { name: /E2E 多視窗筆記/ })
    await expect(option).toBeVisible()
    await option.hover()
    await expect(option).toHaveAttribute('aria-selected', 'true')
    await palette.getByRole('combobox').press('ControlOrMeta+Enter')
    await expect(palette).toBeHidden()
  }

  await openNoteInWindow()
  await confirmCreated(page, 1)
  const [created] = await creates(page)
  expect(created.label).toMatch(/^editor-n-[A-Za-z0-9_-]+-[0-9a-f]{8}$/)
  expect(created.url).toMatch(/^\/editor-window\?session=n-/)
  // ⌘↩ 不是一般的 ↩：主視窗不會自己打開這篇
  await expect(page.getByRole('textbox', { name: '標題', exact: true })).not.toHaveValue('E2E 多視窗筆記')

  await openNoteInWindow()
  await expect.poll(async () => (await windowCalls(page)).filter(call => call.cmd === 'plugin:window|set_focus').map(call => call.label)).toEqual([created.label])
  expect(await creates(page)).toHaveLength(1)
})

test('⌘K 選中待審提案按 ⌘↩：開提案視窗', async ({ page }) => {
  await addSourceAndWaitForProposal(page, 'E2E 面板新視窗提案\n從命令面板用 ⌘↩ 開新視窗。')
  await page.getByRole('navigation', { name: '主要導覽' }).getByRole('button', { name: '總覽', exact: true }).click()

  const palette = await openPalette(page)
  await palette.getByRole('combobox').fill('面板新視窗提案')
  const option = palette.getByRole('group', { name: '待審提案' }).getByRole('option', { name: /E2E 面板新視窗提案/ })
  await expect(option).toBeVisible()
  await option.hover()
  await expect(option).toHaveAttribute('aria-selected', 'true')
  await palette.getByRole('combobox').press('ControlOrMeta+Enter')
  await expect(palette).toBeHidden()

  await confirmCreated(page, 1)
  const [created] = await creates(page)
  expect(created.label).toMatch(/^proposal-/)
  // ⌘↩ 不切到工作台
  await expect(page.getByRole('region', { name: '工作台' })).toBeHidden()
})
