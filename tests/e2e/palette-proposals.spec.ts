// Fork（almanac ALMNC-122.7）：⌘K 面板的「待審提案」分組與「交給夥伴」。
// 1. 搜尋跳提案：新增資料源讓指揮官（mock AI）產生一張提案 → 回總覽 → ⌘K 搜尋 → 選「待審提案」那列 → 工作台展開那張提案。
// 2. 交給夥伴：⌘K 輸入一句話（標題都不符合，交給夥伴排第一列）→ Tab 換到研究員 → 選兩次 → 研究員（mock AI 呼叫 note_create_file）存成草稿 → 工作台出現提案。
import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

let mock: TauriMockController
let pageErrors: Error[] = []

interface ChatBody {
  tools?: Array<{ function?: { name?: string } }>
  messages?: Array<{ role?: string, content?: unknown }>
}

function completion(message: Record<string, unknown>, finishReason = 'stop') {
  return { id: 'e2e', object: 'chat.completion', created: 0, model: 'e2e-chat', choices: [{ index: 0, message: { role: 'assistant', ...message }, finish_reason: finishReason }], usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } }
}

function sidebarAddButton(page: Page) {
  return page.getByRole('button', { name: '新增', exact: true }).first()
}

async function openPalette(page: Page) {
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog', { name: '命令面板' })
  await expect(palette).toBeVisible()
  return palette
}

test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', error => {
    pageErrors.push(error)
  })
  mock = await setupTauriMock(page)
  await page.goto('/core/main')
  await waitForMainBoot(page)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toHaveLength(0)
})

test('⌘K 搜尋待審提案，選了直接打開工作台的那張提案', async ({ page }) => {
  await sidebarAddButton(page).click()
  await page.getByRole('menuitem', { name: /新增資料源/ }).click()
  const dialog = page.getByRole('dialog', { name: '新增資料源' })
  await dialog.getByRole('textbox').fill('E2E 面板跳提案筆記\n從命令面板搜尋這張提案，選了要跳到工作台。')
  await dialog.getByRole('button', { name: /儲存文字/ }).click()

  const workbench = page.getByRole('region', { name: '工作台' })
  await expect(workbench.getByRole('tab', { name: /審核\s*1/ })).toBeVisible({ timeout: 20_000 })

  // 離開工作台，再從面板找回來
  await page.getByRole('navigation', { name: '主要導覽' }).getByRole('button', { name: '總覽', exact: true }).click()
  await expect(workbench).toBeHidden()

  const palette = await openPalette(page)
  // 空查詢不列待審提案
  await expect(palette.getByRole('group', { name: '待審提案' })).toBeHidden()
  await palette.getByRole('combobox').fill('面板跳提案')
  const option = palette.getByRole('group', { name: '待審提案' }).getByRole('option', { name: /E2E 面板跳提案筆記/ })
  await expect(option).toBeVisible()
  await option.click()

  await expect(palette).toBeHidden()
  await expect(workbench).toBeVisible()
  const card = workbench.getByRole('button', { name: /E2E 面板跳提案筆記/ })
  await expect(card).toHaveAttribute('aria-expanded', 'true')
})

test('⌘K 最後一列交給夥伴：Tab 換夥伴，夥伴產生的提案出現在工作台', async ({ page }) => {
  const DRAFT = 'E2E 夥伴提案.md'
  const prompts: string[] = []
  mock.setAiHandler(req => {
    if (req.path === '/models') return { object: 'list', data: [{ id: 'e2e-chat', object: 'model', created: 0, owned_by: 'e2e' }] }
    const body = (req.body ?? {}) as ChatBody
    if (!body.tools?.some(tool => tool.function?.name === 'note_create_file')) return completion({ content: 'OK' })
    const messages = body.messages ?? []
    if (!messages.some(message => message.role === 'tool')) {
      prompts.push(messages.filter(message => message.role === 'user').map(message => String(message.content)).join('\n'))
      return completion({
        content: null,
        tool_calls: [{
          id: 'call-e2e-hand-off',
          type: 'function',
          function: { name: 'note_create_file', arguments: JSON.stringify({ fileName: DRAFT, content: '# E2E 夥伴提案\n\n整理京都行程的重點。' }) },
        }],
      }, 'tool_calls')
    }
    return completion({ content: '已存成草稿。' })
  })

  // 預設夥伴（指揮官、秘書、研究員）建好之後再開面板
  await expect(page.getByRole('button', { name: 'Nora · 研究員' })).toBeVisible({ timeout: 15_000 })

  const palette = await openPalette(page)
  const input = palette.getByRole('combobox')
  await input.fill('幫我整理京都行程')
  // 標題都不符合：交給夥伴放在「沒有標題符合」那一組
  const handOffGroup = palette.getByRole('group', { name: '沒有標題符合「幫我整理京都行程」' })
  await expect(handOffGroup.getByRole('option', { name: '交給 Mia · 指揮官 產生提案：幫我整理京都行程' })).toBeVisible()

  // Tab 換下一位、⇧Tab 換回上一位；焦點留在輸入框
  await input.press('Tab')
  await expect(handOffGroup.getByRole('option', { name: '交給 Leo · 秘書 產生提案：幫我整理京都行程' })).toBeVisible()
  await input.press('Tab')
  await expect(handOffGroup.getByRole('option', { name: '交給 Nora · 研究員 產生提案：幫我整理京都行程' })).toBeVisible()
  await expect(input).toBeFocused()

  // 「>」開頭只列指令，沒有交給夥伴這一列
  await input.fill('>設定')
  await expect(palette.getByRole('option', { name: /^交給 / })).toHaveCount(0)
  await expect(palette.getByRole('option', { name: /開啟設定/ })).toBeVisible()

  await input.fill('幫我整理京都行程')
  const handOff = handOffGroup.getByRole('option', { name: '交給 Nora · 研究員 產生提案：幫我整理京都行程' })
  await expect(handOff).toBeVisible()
  // 第一次只顯示要送出的內容，再選一次才送出（防止誤送）
  await handOff.click()
  await expect(palette).toBeVisible()
  await handOffGroup.getByRole('option', { name: '再按一次 Enter 交給 Nora · 研究員 產生提案：幫我整理京都行程' }).click()
  await expect(palette).toBeHidden()

  const sent = page.getByText('已交給 Nora · 研究員，提案好了會出現在工作台')
  await expect(sent).toBeVisible()
  await expect.poll(() => prompts.join('\n')).toContain('幫我整理京都行程')
  // 夥伴開始工作後可能再疊一則 toast 擋住這顆按鈕（sonner 疊放，滑鼠移上去才展開），直接觸發按鈕的 click。
  await page.getByRole('button', { name: '打開工作台' }).dispatchEvent('click')

  const workbench = page.getByRole('region', { name: '工作台' })
  await expect(workbench).toBeVisible()
  await expect(workbench.getByRole('button', { name: new RegExp(`新增 ${DRAFT.replace('.', '\\.')}`) })).toBeVisible({ timeout: 20_000 })
  // 審核前不寫進筆記庫
  expect(mock.listVaultFiles()).not.toContain(DRAFT)
})
