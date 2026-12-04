// Fork（almanac ALMNC-122.11）：提案逐段審核的純函式——切段、只套用選中的段（相鄰段、檔首檔尾、新檔）、能不能逐段審核。
import { describe, expect, it } from 'vitest'
import type { Proposal } from '@/lib/collect/types'
import { applyHunks, hunkOutcome, hunkRows, hunkTargetOf, narrowDraft, narrowProposal, proposalHunks } from './hunks'
import type { DecideItem } from './project'

const BEFORE = '# 步行與健康\n\n每天走路有助於心血管健康，\n一般建議至少一萬步。\n\n## 相關\n'
const AFTER = '# 步行與健康\n\n每天走路有助於心血管健康，\n7,000 步後效益趨緩。\n\n## 相關\n- [[健康]]\n'

describe('proposalHunks／applyHunks', () => {
  it('隔著沒變的行是兩段；全選＝提議內容、全不選＝原文', () => {
    const { hunks } = proposalHunks(BEFORE, AFTER)
    expect(hunks).toHaveLength(2)
    expect(hunks.map(hunk => [hunk.added, hunk.removed])).toEqual([[1, 1], [1, 0]])
    expect(applyHunks(BEFORE, AFTER, [0, 1])).toBe(AFTER)
    expect(applyHunks(BEFORE, AFTER, [])).toBe(BEFORE)
  })

  it('只接受一段：另一段維持原文', () => {
    expect(applyHunks(BEFORE, AFTER, [0])).toBe('# 步行與健康\n\n每天走路有助於心血管健康，\n7,000 步後效益趨緩。\n\n## 相關\n')
    expect(applyHunks(BEFORE, AFTER, [1])).toBe('# 步行與健康\n\n每天走路有助於心血管健康，\n一般建議至少一萬步。\n\n## 相關\n- [[健康]]\n')
  })

  it('相鄰段（只隔一行空行）各自套用，不互相吃掉', () => {
    const before = '甲\n\n乙\n'
    const after = '甲改\n\n乙改\n'
    expect(proposalHunks(before, after).hunks).toHaveLength(2)
    expect(applyHunks(before, after, [0])).toBe('甲改\n\n乙\n')
    expect(applyHunks(before, after, [1])).toBe('甲\n\n乙改\n')
  })

  it('檔首與檔尾的段', () => {
    const before = '中間\n'
    const after = '開頭\n中間\n結尾\n'
    expect(proposalHunks(before, after).hunks).toHaveLength(2)
    expect(applyHunks(before, after, [0])).toBe('開頭\n中間\n')
    expect(applyHunks(before, after, [1])).toBe('中間\n結尾\n')
  })

  it('原文最後一行沒有換行、CRLF 都照原文保留', () => {
    expect(applyHunks('一\r\n二\r\n三', '一\r\n二改\r\n三', [0])).toBe('一\r\n二改\r\n三')
    // 原文最後一行沒換行又在後面接著寫：那一行（補上換行）和新增的行算同一段
    const before = '一\n二\n三'
    const after = '一改\n二\n三\n四'
    expect(proposalHunks(before, after).hunks).toHaveLength(2)
    expect(applyHunks(before, after, [0, 1])).toBe(after)
    expect(applyHunks(before, after, [0])).toBe('一改\n二\n三')
    expect(applyHunks(before, after, [1])).toBe('一\n二\n三\n四')
  })

  it('新檔整份是一段', () => {
    const { hunks } = proposalHunks(null, '# 新筆記\n\n內容\n')
    expect(hunks).toHaveLength(1)
    expect(applyHunks(null, '# 新筆記\n\n內容\n', [0])).toBe('# 新筆記\n\n內容\n')
    expect(applyHunks(null, '# 新筆記\n\n內容\n', [])).toBe('')
  })

  it('畫面上的一段帶前後文，碰到別段就停', () => {
    const parsed = proposalHunks(BEFORE, AFTER)
    expect(hunkRows(parsed, parsed.hunks[0])).toEqual([
      { type: 'context', text: '' },
      { type: 'context', text: '每天走路有助於心血管健康，' },
      { type: 'remove', text: '一般建議至少一萬步。' },
      { type: 'add', text: '7,000 步後效益趨緩。' },
      { type: 'context', text: '' },
      { type: 'context', text: '## 相關' },
    ])
    expect(hunkRows(parsed, parsed.hunks[1])).toEqual([{ type: 'context', text: '' }, { type: 'context', text: '## 相關' }, { type: 'add', text: '- [[健康]]' }])
  })

  it('hunkOutcome：全選、全略過、部分', () => {
    expect(hunkOutcome(2, [])).toEqual({ kind: 'all' })
    expect(hunkOutcome(2, [0, 1])).toEqual({ kind: 'none' })
    expect(hunkOutcome(2, [1])).toEqual({ kind: 'partial', accepted: [0] })
  })
})

function item(overrides: Partial<DecideItem> = {}): DecideItem {
  return {
    key: 'collect:i:p', source: 'collect', kind: 'update', title: 'a.md', origin: '', summary: '', when: '', at: 0,
    preview: { type: 'file', path: 'a.md', diff: null }, duplicates: [], ref: { source: 'collect', itemId: 'i', proposalId: 'p' }, status: 'wait',
    changes: [{ target: 'note', path: 'a.md', before: BEFORE, after: AFTER }],
    ...overrides,
  }
}

const change: NonNullable<Proposal['change']> = { toolName: 'note_update_file', args: { filePath: 'a.md', content: AFTER }, kind: 'update', path: 'a.md', content: AFTER, baseContent: BEFORE, summary: '' }

describe('hunkTargetOf：哪些提案能逐段審核', () => {
  it('收集提案的檔案變更（修改、新增筆記）、單則筆記變更、任務中心的修改草稿', () => {
    expect(hunkTargetOf(item(), { proposal: { change } })).toMatchObject({ source: 'change', total: 2 })
    expect(hunkTargetOf(item(), { proposal: { edits: [{ path: 'a.md', baseContent: BEFORE, content: AFTER, summary: '' }] } })).toMatchObject({ source: 'edit', total: 2 })
    const draft = item({ key: 'draft:t:d', source: 'draft', ref: { source: 'draft', taskId: 't', draftId: 'd' } })
    expect(hunkTargetOf(draft, { draft: { toolName: 'note_update_file', kind: 'update' } })).toMatchObject({ source: 'draft', total: 2 })
    const created = item({ changes: [{ target: 'note', path: 'b.md', before: null, after: '# b\n' }] })
    expect(hunkTargetOf(created, { proposal: { change: { ...change, toolName: 'note_create_file', kind: 'create', baseContent: null } } })).toMatchObject({ total: 1 })
  })

  it('多份改動、刪除、搬移、其他工具、MOC、研究、領域或記憶 → 只能整張接受', () => {
    expect(hunkTargetOf(item({ changes: [...item().changes!, ...item().changes!] }), { proposal: { change } })).toBeNull()
    expect(hunkTargetOf(item({ changes: [{ target: 'note', path: 'a.md', before: BEFORE, after: null }] }), { proposal: { change } })).toBeNull()
    expect(hunkTargetOf(item(), { proposal: { change: { ...change, toolName: 'note_move_file' } } })).toBeNull()
    expect(hunkTargetOf(item(), { proposal: { edits: [{ path: 'a.md', baseContent: BEFORE, content: AFTER, summary: '', moc: { id: 'M-1', change: {} as never } }] } })).toBeNull()
    expect(hunkTargetOf(item(), { proposal: { edits: [{ path: 'a.md', baseContent: BEFORE, content: AFTER, summary: '' }], domainEdits: [{ domainId: 'd', baseOverview: '', overview: 'x', summary: '' }] } })).toBeNull()
    expect(hunkTargetOf(item({ changes: [{ target: 'domain', path: 'd', before: 'a', after: 'b' }] }), { proposal: { change } })).toBeNull()
    expect(hunkTargetOf(item({ mocReview: { id: 'm', name: 'M', week: 'w' } }), { proposal: { change } })).toBeNull()
    expect(hunkTargetOf(item(), {})).toBeNull()
    const draft = item({ key: 'draft:t:d', source: 'draft', ref: { source: 'draft', taskId: 't', draftId: 'd' } })
    expect(hunkTargetOf(draft, { draft: { toolName: 'organize_apply', kind: 'update' } })).toBeNull()
  })

  it('narrowProposal／narrowDraft：換成只含選中段的內容（工具參數一起換）', () => {
    const content = applyHunks(BEFORE, AFTER, [1])
    const narrowed = narrowProposal({ change }, content)
    expect(narrowed.change?.content).toBe(content)
    expect(narrowed.change?.args.content).toBe(content)
    expect(narrowed.change?.args.filePath).toBe('a.md')
    expect(narrowProposal({ edits: [{ path: 'a.md', baseContent: BEFORE, content: AFTER, summary: '' }] }, content).edits?.[0]?.content).toBe(content)
    expect(narrowDraft({ content: AFTER, args: { filePath: 'a.md', content: AFTER } }, content)).toEqual({ content, args: { filePath: 'a.md', content } })
  })
})
