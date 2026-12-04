// Fork（almanac ALMNC-122.12）：提案視窗與主視窗之間的約定。
// 提案視窗按「接受／略過」時不自己改資料，送 DECIDE 給主視窗；主視窗用工作台現在的狀態找回那張提案、照工作台同一套動作執行
// （寫入、活動紀錄、可以按 Z 復原），再送 DECIDED 回提案視窗。提案已經在別處處理掉就回 gone，不會重複寫入。
import type { Undo } from '@/lib/workbench/actions'
import type { WorkbenchCard } from '@/lib/workbench/cards'

export const PROPOSAL_WINDOW_DECIDE = 'proposal-window:decide'
export const PROPOSAL_WINDOW_DECIDED = 'proposal-window:decided'

export type ProposalWindowAction = 'accept' | 'drop'

export interface ProposalWindowDecideRequest {
  /** 送出要求的提案視窗 label（回覆送回這裡）。 */
  label: string
  key: string
  action: ProposalWindowAction
}

export interface ProposalWindowDecidedReply {
  label: string
  key: string
  action: ProposalWindowAction
  outcome: 'done' | 'gone' | 'failed'
  message?: string
}

export function isDecideRequest(value: unknown): value is ProposalWindowDecideRequest {
  if (!value || typeof value !== 'object') return false
  const request = value as Partial<ProposalWindowDecideRequest>
  return typeof request.label === 'string' && typeof request.key === 'string'
    && (request.action === 'accept' || request.action === 'drop')
}

export interface DecideDeps {
  /** 主視窗目前工作台上的那張提案；已經處理掉、不在了就回 null。 */
  find: (key: string) => WorkbenchCard | null
  accept: (card: WorkbenchCard) => Promise<Undo>
  drop: (card: WorkbenchCard) => Promise<Undo>
  /** 記一筆可以復原的紀錄（工作台的 Z）。 */
  record: (card: WorkbenchCard, action: ProposalWindowAction, undo: Undo) => void
}

/** 主視窗收到提案視窗的要求後執行；同一張提案同時只處理一次（連按兩下不會寫兩次）。 */
export function createDecideHandler(deps: DecideDeps) {
  const running = new Set<string>()
  return async (request: ProposalWindowDecideRequest): Promise<ProposalWindowDecidedReply> => {
    const base = { label: request.label, key: request.key, action: request.action }
    if (running.has(request.key)) return { ...base, outcome: 'gone' }
    const card = deps.find(request.key)
    if (!card || card.disabledActions?.includes(request.action) || !card.actions.includes(request.action)) {
      return { ...base, outcome: 'gone' }
    }
    running.add(request.key)
    try {
      const undo = request.action === 'accept' ? await deps.accept(card) : await deps.drop(card)
      deps.record(card, request.action, undo)
      return { ...base, outcome: 'done' }
    } catch (error) {
      return { ...base, outcome: 'failed', message: error instanceof Error ? error.message : String(error) }
    } finally {
      running.delete(request.key)
    }
  }
}
