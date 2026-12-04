// Fork（almanac ALMNC-122.11）：工作台提案的逐段審核。純函式、無 I/O。
// 切段與組字沿用 agent 逐處審核（lib/agent/hunk-review.ts，ALMNC-76）的逐行差異（buildLineDiff）與 composeHunkContent，
// 畫面顯示的段與套用時寫入的段是同一份切段。不同處：工作台的「段」不含前後文——連續的改動行算一段，
// 中間隔著沒變的行（例如段落之間的空行）就是兩段；前後文只在畫面上顯示，不影響切段。
import { buildDiffSegments, composeHunkContent, describeDiffHunks, resolveHunkReview, type DiffHunk, type HunkReviewOutcome } from '@/lib/agent/hunk-review'
import { buildLineDiff, type LineDiff } from '@/lib/agent/text-diff'
import type { Proposal } from '@/lib/collect/types'
import type { ContentChange } from '@/lib/workbench/risk'
import type { DecideItem } from './project'

export type { DiffHunk, HunkReviewOutcome }

export interface ProposalHunks {
  lines: LineDiff[]
  hunks: DiffHunk[]
}

/** before → after 的逐段差異；before 為 null（新檔）時整份內容是一段。 */
export function proposalHunks(before: string | null, after: string): ProposalHunks {
  const lines = buildLineDiff(before ?? '', after)
  return { lines, hunks: describeDiffHunks(lines, buildDiffSegments(lines, 0)) }
}

/** 只把選中的段套回原文：選中的段寫入提議的行，沒選的段保留原文的行，沒變的行與換行符號照原文。 */
export function applyHunks(before: string | null, after: string, accepted: Iterable<number>): string {
  const { lines, hunks } = proposalHunks(before, after)
  return composeHunkContent(lines, hunks, new Set(accepted))
}

/** 全部選＝整張照原本套用；全部略過＝略過整張；其餘只套用選中的段（同 ALMNC-76 的判斷）。 */
export function hunkOutcome(total: number, skipped: Iterable<number>): HunkReviewOutcome {
  return resolveHunkReview(total, new Set(skipped))
}

export type HunkRow = { type: 'context' | 'remove' | 'add', text: string }

/** 畫面上的一段：改動行＋前後最多 context 行沒變的行（碰到別段的改動就停）。 */
export function hunkRows({ lines }: ProposalHunks, hunk: DiffHunk, context = 2): HunkRow[] {
  const rows: HunkRow[] = []
  let start = hunk.from
  while (start > 0 && hunk.from - start < context && lines[start - 1].type === 'equal') start--
  let end = hunk.to
  while (end < lines.length && end - hunk.to < context && lines[end].type === 'equal') end++
  for (let index = start; index < end; index++) {
    const line = lines[index]
    rows.push({ type: line.type === 'equal' ? 'context' : line.type, text: line.text.replace(/\r?\n$/, '') })
  }
  return rows
}

/** 能逐段套用的工具：照 args.content 寫入整份內容（新增、修改筆記）。其他工具（搬移、刪除、整理）只能整張接受。 */
const HUNK_TOOLS: readonly string[] = ['note_update_file', 'note_create_file']

export type HunkSource = 'change' | 'edit' | 'draft'

/** 一張可以逐段審核的提案：只改一份筆記、有完整前後文、而且寫入方式能換成只含選中段的內容。 */
export interface HunkTarget {
  source: HunkSource
  change: ContentChange & { after: string }
  total: number
}

/** 提案的原始資料：收集提案（stores/collect）或任務中心的草稿；給畫面與接受流程共用的判斷。 */
export interface HunkOrigin {
  proposal?: Pick<Proposal, 'change' | 'edits' | 'domainEdits' | 'memoryEdits' | 'membershipTransfers' | 'mocBranch' | 'mocReview' | 'research'>
  draft?: { toolName?: string, kind: string }
}

function sourceOf(item: DecideItem, origin: HunkOrigin): HunkSource | null {
  if (item.ref.source === 'collect') {
    const proposal = origin.proposal
    if (!proposal || proposal.research || proposal.mocBranch || proposal.mocReview) return null
    if (proposal.change) {
      const change = proposal.change
      return HUNK_TOOLS.includes(change.toolName) && (change.kind === 'update' || change.kind === 'create') && !proposal.edits?.length ? 'change' : null
    }
    const edits = proposal.edits ?? []
    if (edits.length !== 1 || edits[0].moc || proposal.domainEdits?.length || proposal.memoryEdits?.length || proposal.membershipTransfers?.length) return null
    return 'edit'
  }
  if (item.ref.source === 'draft') {
    const draft = origin.draft
    return draft?.toolName && HUNK_TOOLS.includes(draft.toolName) && (draft.kind === 'update' || draft.kind === 'create') ? 'draft' : null
  }
  return null
}

export function hunkTargetOf(item: DecideItem | undefined, origin: HunkOrigin): HunkTarget | null {
  if (!item || item.research || item.researchReview || item.mocReview || item.changes?.length !== 1) return null
  const [change] = item.changes
  if (change.target !== 'note' || change.after === null) return null
  const source = sourceOf(item, origin)
  if (!source) return null
  const total = proposalHunks(change.before, change.after).hunks.length
  return total ? { source, change: { ...change, after: change.after }, total } : null
}

/** 收集提案換成只含選中段的內容（檔案變更連同工具參數一起換）。 */
export function narrowProposal<T extends Pick<Proposal, 'change' | 'edits'>>(proposal: T, content: string): T {
  if (proposal.change) return { ...proposal, change: { ...proposal.change, content, args: { ...proposal.change.args, content } } }
  if (proposal.edits?.length === 1) return { ...proposal, edits: [{ ...proposal.edits[0], content }] }
  return proposal
}

/** 任務中心的草稿換成只含選中段的內容。 */
export function narrowDraft<T extends { content?: string, args: Record<string, unknown> }>(draft: T, content: string): T {
  return { ...draft, content, args: { ...draft.args, content } }
}
