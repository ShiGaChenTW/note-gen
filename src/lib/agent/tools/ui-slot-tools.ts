// Fork（almanac ALMNC-110.2）：夥伴修改可自訂區塊的三個工具。
// - ui_slot_list：列出插槽；給了畫面名稱就順便對應（對到、多個候選、對不到）。
// - ui_slot_read：讀插槽目前的內容與 OpenUI Lang 寫法。
// - ui_slot_propose_edit：提出新內容。先過解析與元件白名單檢查（validateLivePage），過了才在對話裡預覽；
//   使用者按「套用」才寫入（存前一版到歷史），按「放棄」什麼都不寫。檢查失敗：第一次請夥伴修正重試，第二次就停、回報原因。
// 權限邊界：插槽只能用登記表裡的 id 指定（不收路徑），寫入只經過 createUiSlotFiles（只碰 `.notegen/slots/` 底下）；
// 這組工具不提供其他檔案或筆記的寫入。工具只在實驗旗標 almanacUiSlotsV1 打開且是 V3 桌面時提供（uiSlotToolsAvailable）。
// Fork（almanac ALMNC-110.3）：整頁插槽（kind: page，目前只有領域頁版面 domain-page）要另外打開子旗標
// almanacUiSlotsDomainPageV1 才列出、可讀可改；檢查與寫法說明依插槽種類（區塊用即時頁面的，整頁用領域頁整頁的）。
import { DEFAULT_LOCALE, LANGUAGE_STORAGE_KEY, normalizeLocale } from '@/i18n/config'
import { checkIsTauri, isMobileDevice } from '@/lib/check'
import { isUiV3 } from '@/lib/fork-ui'
import { findUiSlot, resolveUiSlot, UI_SLOTS, type UiSlotDefinition } from '@/lib/ui-slots/registry'
import { getWorkspaceAbsolutePath } from '@/lib/workspace'
import { useUiSlotStore, type UiSlotProposal, type UiSlotProposalDecision } from '@/stores/ui-slots'
import type { AgentTool, AgentToolExecutionContext, AgentToolResult } from '../types'

export const UI_SLOT_TOOL_NAMES = new Set(['ui_slot_list', 'ui_slot_read', 'ui_slot_propose_edit'])
/** 同一次執行、同一個插槽，檢查失敗幾次後就不再接受（第一次失敗可以重試一次）。 */
export const UI_SLOT_MAX_INVALID_ATTEMPTS = 2

/** 旗標打開、V3、桌面版才提供這組工具。設定 store 延後載入（runtime 不必因此先載入整個設定）。 */
export async function uiSlotToolsAvailable(): Promise<boolean> {
  if (!isUiV3() || !checkIsTauri() || isMobileDevice()) return false
  try {
    const { default: useSettingStore } = await import('@/stores/setting')
    return useSettingStore.getState().almanacUiSlotsV1 === true
  } catch {
    return false
  }
}

/** 整頁插槽（領域頁版面）的子旗標。設定 store 一樣延後載入。 */
export async function uiSlotPagesEnabled(): Promise<boolean> {
  try {
    const { default: useSettingStore } = await import('@/stores/setting')
    return useSettingStore.getState().almanacUiSlotsDomainPageV1 === true
  } catch {
    return false
  }
}

/** App 目前的語言：跟 NextIntlProvider 用同一個來源，預設內容才會跟畫面上的插槽同語言（<html lang> 不會跟著換）。 */
export function appLocale(): string {
  try {
    return normalizeLocale(localStorage.getItem(LANGUAGE_STORAGE_KEY))
  } catch {
    return DEFAULT_LOCALE
  }
}

export interface UiSlotToolDeps {
  workspace: () => Promise<string>
  locale: () => string
  /** 整頁插槽是否可用（子旗標）。 */
  pagesEnabled: () => Promise<boolean>
  requestDecision: (proposal: UiSlotProposal, signal?: AbortSignal) => Promise<UiSlotProposalDecision>
  onChanged: (slotId: string) => void
  newId: () => string
}

const defaultDeps: UiSlotToolDeps = {
  workspace: () => getWorkspaceAbsolutePath(),
  locale: appLocale,
  pagesEnabled: uiSlotPagesEnabled,
  requestDecision: (proposal, signal) => useUiSlotStore.getState().requestDecision(proposal, signal),
  onChanged: slotId => useUiSlotStore.getState().bump(slotId),
  newId: () => crypto.randomUUID(),
}

const slotIds = UI_SLOTS.map(slot => slot.id)

/** OpenUI（解析器、元件庫）只在真的用到時才載入，旗標關閉時不載入（同 110.1）。 */
async function loadOpenUi() {
  const [program, generate, files, programs, domainPage] = await Promise.all([
    import('@/lib/live-pages/program'),
    import('@/lib/live-pages/generate'),
    import('@/lib/ui-slots/files'),
    import('@/lib/ui-slots/programs'),
    import('@/lib/ui-slots/domain-page-program'),
  ])
  return {
    normalize: program.normalizeLivePageSource,
    validate: programs.validateUiSlotSource,
    guide: (slot: UiSlotDefinition, locale: string) => slot.kind === 'page' ? domainPage.domainPageSystemPrompt(locale) : generate.livePageSystemPrompt(locale),
    files: files.createUiSlotFiles,
  }
}

function describe(slot: UiSlotDefinition) {
  return { slotId: slot.id, kind: slot.kind, name: slot.name, screen: slot.screen, aliases: [...slot.aliases] }
}

async function enabledSlots(deps: UiSlotToolDeps): Promise<UiSlotDefinition[]> {
  const pages = await deps.pagesEnabled().catch(() => false)
  return UI_SLOTS.filter(slot => slot.kind !== 'page' || pages)
}

async function slotFromInput(input: Record<string, unknown>, deps: UiSlotToolDeps): Promise<UiSlotDefinition | AgentToolResult> {
  const slot = typeof input.slotId === 'string' ? findUiSlot(input.slotId) : undefined
  const enabled = await enabledSlots(deps)
  if (slot && enabled.includes(slot)) return slot
  return {
    ok: false,
    error: slot ? 'UI_SLOT_DISABLED' : 'UNKNOWN_UI_SLOT',
    message: `${slot ? `The block ${slot.name} is turned off in this app.` : 'Unknown slot.'} Use one of: ${enabled.map(item => item.id).join(', ')} (see ui_slot_list). These tools cannot write any other file.`,
  }
}

async function workspaceOf(deps: UiSlotToolDeps): Promise<string | AgentToolResult> {
  try {
    const workspace = await deps.workspace()
    if (workspace) return workspace
  } catch {
    // 下面回報沒有筆記庫。
  }
  return { ok: false, error: 'WORKSPACE_UNAVAILABLE', message: 'No vault is open, so the block cannot be read or changed.' }
}

export function buildUiSlotTools(deps: UiSlotToolDeps = defaultDeps): AgentTool[] {
  /** `${runId}:${slotId}` → 檢查失敗次數。 */
  const invalidAttempts = new Map<string, number>()

  const listTool: AgentTool = {
    name: 'ui_slot_list',
    title: '列出可自訂區塊',
    category: 'system',
    risk: 'read',
    description: 'List the customizable blocks (UI slots) the user can change by asking you, for example the block on the overview (總覽) or on every domain page (領域總覽). A slot of kind "page" (領域頁版面, if listed) is the whole domain page layout: use it when the user wants to reorder, hide or add blocks on the domain page (定位問題、從這裡開始、章節、重點結論、待釐清、相關領域); a "block" slot only changes the content of that one block. Pass the screen or block name exactly as the user said it in screen to match it to one slot. If the result is ambiguous or none, ask the user which block they mean with ask_user_question (use the candidate names as options) before reading or proposing anything. Never guess.',
    inputSchema: {
      type: 'object',
      properties: {
        screen: { type: 'string', maxLength: 200, description: 'Screen or block name in the user\'s words, e.g. 總覽.' },
      },
      additionalProperties: false,
    },
    execute: async input => {
      const enabled = await enabledSlots(deps)
      const slots = enabled.map(describe)
      if (typeof input.screen !== 'string' || !input.screen.trim()) {
        return { ok: true, message: `There are ${slots.length} customizable blocks.`, data: { slots } }
      }
      const match = resolveUiSlot(input.screen, enabled)
      if (match.status === 'matched') {
        return {
          ok: true,
          message: `"${input.screen}" is the block ${match.slot.name} (${match.slot.id}). Read it with ui_slot_read, then propose the new page with ui_slot_propose_edit.`,
          data: { match: 'matched', slot: describe(match.slot), slots },
        }
      }
      const candidates = match.status === 'ambiguous' ? match.candidates.map(describe) : slots
      return {
        ok: true,
        message: match.status === 'ambiguous'
          ? `"${input.screen}" could mean several blocks: ${candidates.map(slot => slot.name).join('、')}. Ask the user which one with ask_user_question before changing anything.`
          : `No block matches "${input.screen}". Ask the user which block they mean with ask_user_question, offering: ${candidates.map(slot => slot.name).join('、')}.`,
        data: { match: match.status, candidates, slots },
      }
    },
  }

  const readTool: AgentTool = {
    name: 'ui_slot_read',
    title: '讀取可自訂區塊',
    category: 'system',
    risk: 'read',
    description: 'Read the current OpenUI Lang page of one customizable block (UI slot) and the syntax rules for writing a new one. Call before ui_slot_propose_edit.',
    inputSchema: {
      type: 'object',
      properties: { slotId: { type: 'string', enum: slotIds } },
      required: ['slotId'],
      additionalProperties: false,
    },
    execute: async input => {
      const slot = await slotFromInput(input, deps)
      if ('ok' in slot) return slot
      const workspace = await workspaceOf(deps)
      if (typeof workspace !== 'string') return workspace
      const openUi = await loadOpenUi()
      const guide = openUi.guide(slot, deps.locale())
      let source: string | null
      try {
        source = await openUi.files(workspace).read(slot.id)
      } catch {
        return {
          ok: true,
          message: `The block ${slot.name} has an unreadable page file; a proposal will replace it.`,
          data: { slot: describe(slot), isDefault: false, broken: true, source: slot.defaultSource(deps.locale()), guide },
        }
      }
      return {
        ok: true,
        message: source === null ? `The block ${slot.name} shows its default content.` : `The block ${slot.name} has a custom page.`,
        data: { slot: describe(slot), isDefault: source === null, source: source ?? slot.defaultSource(deps.locale()), guide },
      }
    },
  }

  const proposeTool: AgentTool = {
    name: 'ui_slot_propose_edit',
    title: '提出區塊修改',
    category: 'system',
    risk: 'file-update',
    ownApproval: true,
    description: 'Propose a complete new OpenUI Lang page for one customizable block (UI slot). It only changes that block\'s page file, never notes or other files. The page is checked first (parser and component whitelist); if the check fails, fix the reported problem and call again once. If it fails again, stop and tell the user the reason. A valid page is shown to the user as a preview with Apply / Discard and this call waits for their choice. Say what you changed only if it was applied.',
    inputSchema: {
      type: 'object',
      properties: {
        slotId: { type: 'string', enum: slotIds },
        source: { type: 'string', minLength: 1, maxLength: 16_384, description: 'The full new page, starting with root = Page([...]) (or root = DomainPage([...]) for the domain page layout).' },
        summary: { type: 'string', minLength: 1, maxLength: 200, description: 'One short line in the user\'s language describing the change.' },
      },
      required: ['slotId', 'source', 'summary'],
      additionalProperties: false,
    },
    execute: async (input, context: AgentToolExecutionContext) => {
      const slot = await slotFromInput(input, deps)
      if ('ok' in slot) return slot
      if (typeof input.source !== 'string' || typeof input.summary !== 'string' || !input.summary.trim()) {
        return { ok: false, error: 'INVALID_INPUT', message: 'Provide slotId, the full new page as source, and a one-line summary.' }
      }
      const attemptKey = `${context.runId}:${slot.id}`
      const failures = invalidAttempts.get(attemptKey) ?? 0
      if (failures >= UI_SLOT_MAX_INVALID_ATTEMPTS) {
        return { ok: false, error: 'UI_SLOT_RETRY_EXHAUSTED', message: 'This block already failed the check twice in this request. Do not retry. Tell the user the change could not be made and why.' }
      }
      const openUi = await loadOpenUi()
      const source = openUi.normalize(input.source)
      const invalid = openUi.validate(slot.id, source)
      if (invalid) {
        invalidAttempts.set(attemptKey, failures + 1)
        return failures + 1 < UI_SLOT_MAX_INVALID_ATTEMPTS
          ? { ok: false, error: 'INVALID_UI_SLOT_PAGE', message: `The page failed the check: ${invalid}. Nothing was shown or written. Fix this problem (only use the components and queries from ui_slot_read${slot.kind === 'page' ? '; start with root = DomainPage([...]) and use each native block at most once' : ''}) and call ui_slot_propose_edit once more.` }
          : { ok: false, error: 'INVALID_UI_SLOT_PAGE_FINAL', message: `The page failed the check again: ${invalid}. Nothing was shown or written. Do not retry. Tell the user the block could not be changed and give this reason.` }
      }
      invalidAttempts.delete(attemptKey)

      const workspace = await workspaceOf(deps)
      if (typeof workspace !== 'string') return workspace
      const files = openUi.files(workspace)
      let current: string | null
      try {
        current = await files.read(slot.id)
      } catch {
        current = null
      }
      const before = current ?? slot.defaultSource(deps.locale())
      if (before === source) {
        return { ok: false, error: 'NO_CHANGE', message: 'The proposed page is the same as the current one. Nothing to apply.' }
      }

      const decision = await deps.requestDecision({
        id: deps.newId(),
        slotId: slot.id,
        slotName: slot.name,
        before,
        after: source,
        summary: input.summary.trim(),
      }, context.signal)
      if (decision !== 'apply') {
        return { ok: false, error: 'USER_DISCARDED', message: 'The user discarded this change. Nothing was written. Do not propose it again unless the user asks.' }
      }

      if (await deps.workspace().catch(() => '') !== workspace) {
        return { ok: false, error: 'WORKSPACE_CHANGED', message: 'The vault changed while the preview was open, so nothing was written.' }
      }
      try {
        let latest: string | null
        try {
          latest = await files.read(slot.id)
        } catch {
          latest = null
        }
        if (latest !== current) {
          return { ok: false, error: 'UI_SLOT_CHANGED', message: 'The block changed while the preview was open, so nothing was written. Read it again before proposing.' }
        }
        await files.write(slot.id, source)
      } catch (error) {
        return { ok: false, error: 'UI_SLOT_WRITE_FAILED', message: `The change could not be saved: ${error instanceof Error ? error.message : String(error)}` }
      }
      deps.onChanged(slot.id)
      return {
        ok: true,
        message: `Applied. The block ${slot.name} now shows the new page. The previous version was kept; the user can undo it on the block.`,
        data: { slotId: slot.id, applied: true },
      }
    },
  }

  return [listTool, readTool, proposeTool]
}
