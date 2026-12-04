// Fork（almanac ALMNC-122.11）：工作台提案逐段接受。
// 判斷與組字在 lib/decide/hunks.ts（純函式）；這裡讀提案的來源（收集提案或任務中心的草稿）、
// 把來源換成只含選中段的內容，再走原本的整張接受（acceptCard：還原點、衝突比對、操作紀錄、復原都照舊）。
// 寫入失敗（例如檔案在提案之後被改過）就把來源換回原本的提案，略過的段不會因此消失。
import { agentTaskCenter } from '@/lib/agent-tasks'
import { applyHunks, hunkTargetOf, narrowDraft, narrowProposal, type HunkOrigin, type HunkTarget } from '@/lib/decide/hunks'
import type { DecideItem } from '@/lib/decide/project'
import useCollectStore, { type CaptureProposal } from '@/stores/collect'
import { acceptCard, type Undo } from './actions'
import type { WorkbenchCard } from './cards'

/** 這張提案的原始資料（收集提案或草稿）；沒有就是空的（只能整張接受）。 */
export function hunkOriginOf(item: DecideItem): HunkOrigin {
  const ref = item.ref
  if (ref.source === 'collect') {
    return { proposal: useCollectStore.getState().items.find(entry => entry.id === ref.itemId)?.proposals.find(entry => entry.id === ref.proposalId) }
  }
  if (ref.source === 'draft') return { draft: agentTaskCenter.get(ref.taskId)?.drafts.find(entry => entry.id === ref.draftId) }
  return {}
}

export function cardHunkTarget(card: Pick<WorkbenchCard, 'decide'>): HunkTarget | null {
  return card.decide ? hunkTargetOf(card.decide, hunkOriginOf(card.decide)) : null
}

function patchCollect(itemId: string, proposalId: string, patch: (proposal: CaptureProposal) => CaptureProposal) {
  useCollectStore.setState(state => ({
    items: state.items.map(entry => entry.id !== itemId ? entry : {
      ...entry,
      proposals: entry.proposals.map(proposal => proposal.id === proposalId ? patch(proposal) : proposal),
    }),
  }))
}

/** 把來源換成只含選中段的內容；回傳換回原本提案的函式。 */
async function narrowSource(item: DecideItem, content: string): Promise<() => Promise<void>> {
  const ref = item.ref
  if (ref.source === 'collect') {
    const original = useCollectStore.getState().items.find(entry => entry.id === ref.itemId)?.proposals.find(entry => entry.id === ref.proposalId)
    if (!original) throw new Error('proposal not found')
    patchCollect(ref.itemId, ref.proposalId, proposal => narrowProposal(proposal, content))
    return async () => patchCollect(ref.itemId, ref.proposalId, proposal => proposal.status === 'wait' ? { ...original, status: proposal.status } : proposal)
  }
  if (ref.source === 'draft') {
    const task = agentTaskCenter.get(ref.taskId)
    const original = task?.drafts.find(entry => entry.id === ref.draftId)
    if (!task || !original) throw new Error('draft not found')
    await agentTaskCenter.updateDrafts(ref.taskId, task.drafts.map(draft => draft.id === ref.draftId ? narrowDraft(draft, content) : draft))
    return async () => {
      const current = agentTaskCenter.get(ref.taskId)
      if (!current) return
      await agentTaskCenter.updateDrafts(ref.taskId, current.drafts.map(draft => draft.id === ref.draftId && draft.state === 'pending' ? original : draft))
    }
  }
  throw new Error('hunk review unavailable')
}

/** 只接受選中的段（accepted 是段的索引，0 起算）。 */
export async function acceptCardHunks(card: WorkbenchCard, accepted: readonly number[]): Promise<Undo> {
  const item = card.decide
  const target = cardHunkTarget(card)
  if (!item || !target) throw new Error('hunk review unavailable')
  const content = applyHunks(target.change.before, target.change.after, accepted)
  const restore = await narrowSource(item, content)
  const restoreQuietly = () => restore().catch(error => console.error('[workbench] hunk narrowing could not be restored:', error))
  let undo: Undo
  try {
    undo = await acceptCard({ ...card, decide: { ...item, changes: [{ ...target.change, after: content }] } })
  } catch (error) {
    await restoreQuietly()
    throw error
  }
  // 退回後提案回到等你決定：換回完整的原提案，略過的段可以重新審。
  return undo && (async () => {
    const result = await undo()
    if (result !== false) await restoreQuietly()
    return result
  })
}
