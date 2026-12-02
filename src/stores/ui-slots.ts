// Fork（almanac ALMNC-110.2）：可自訂區塊的共用狀態。
// - proposal：夥伴提出的修改（ui_slot_propose_edit）在對話裡等使用者按「套用」或「放棄」；同時只有一份，新的會取代舊的（舊的算放棄）。
// - revisions：插槽內容檔改了（套用、復原、回到預設）就加一，畫面上的插槽據此重新讀檔。
import { create } from 'zustand'

export type UiSlotProposalDecision = 'apply' | 'discard'

export interface UiSlotProposal {
  id: string
  slotId: string
  slotName: string
  /** 目前的內容（預設內容也會放進來，給文字差異用）。 */
  before: string
  after: string
  summary: string
}

interface PendingProposal extends UiSlotProposal {
  settle: (decision: UiSlotProposalDecision) => void
}

interface UiSlotState {
  proposal?: PendingProposal
  revisions: Record<string, number>
  /** 顯示預覽並等使用者決定；signal 中止（停止執行、換對話）算放棄。 */
  requestDecision: (proposal: UiSlotProposal, signal?: AbortSignal) => Promise<UiSlotProposalDecision>
  decide: (id: string, decision: UiSlotProposalDecision) => void
  bump: (slotId: string) => void
}

export const useUiSlotStore = create<UiSlotState>((set, get) => ({
  revisions: {},
  requestDecision: (proposal, signal) => new Promise(resolve => {
    get().proposal?.settle('discard')
    if (signal?.aborted) {
      resolve('discard')
      return
    }
    let settled = false
    const abort = () => settle('discard')
    function settle(decision: UiSlotProposalDecision) {
      if (settled) return
      settled = true
      signal?.removeEventListener('abort', abort)
      if (get().proposal?.id === proposal.id) set({ proposal: undefined })
      resolve(decision)
    }
    signal?.addEventListener('abort', abort, { once: true })
    set({ proposal: { ...proposal, settle } })
  }),
  decide: (id, decision) => {
    const proposal = get().proposal
    if (proposal?.id === id) proposal.settle(decision)
  },
  bump: slotId => set(state => ({ revisions: { ...state.revisions, [slotId]: (state.revisions[slotId] ?? 0) + 1 } })),
}))
