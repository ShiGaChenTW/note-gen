// Fork（almanac ALMNC-122.11）：重現 E2E 的失敗——部分接受一張提案後，掃描補號（ALMNC-69.5）替原本沒有編號的筆記補上 id，
// 復原比對到「檔案在寫入後被改過」就不覆蓋，筆記留在「部分接受＋id」。補號不算之後的修改：復原照常寫回接受前的原文（id 一起退掉）。
import { describe, expect, it } from 'vitest'
import { applyHunks } from '@/lib/decide/hunks'
import { writeV3NoteFields } from '@/lib/v3-model/note'
import { onlyNoteIdAdded, snapshotInputs } from './refs'
import { createOpsService } from './service'
import { createMemoryOpsIo, createMemoryOpsStore } from './testing'

const PATH = '知識/步行與健康.md'
const BEFORE = '---\ntype: knowledge\ntitle: 步行與健康\n---\n# 步行與健康\n\n每天走路有助於心血管健康，\n一般建議至少一萬步。\n\n## 相關\n- [[運動]]\n'
const AFTER = BEFORE.replace('一般建議至少一萬步。', '7,000 步後效益趨緩。').replace('- [[運動]]\n', '- [[運動]]\n- [[健康]]\n')
const SCAN_ID = 'N-20261204-065739-U3MI'

/** 照工作台接受的流程：寫入只含第 1 段的內容，記成這次接受的一批操作（collect/write.ts 的檔案變更路徑）。 */
async function acceptFirstHunk() {
  const io = createMemoryOpsIo({ [PATH]: BEFORE })
  const store = createMemoryOpsStore()
  const service = createOpsService({ fs: io.fs, writer: io.writer, store, now: () => 1_000 })
  const partial = applyHunks(BEFORE, AFTER, [0])
  io.files[PATH] = partial
  await service.recordOps(snapshotInputs([{ path: PATH, before: BEFORE, after: partial }]), { actor: 'commander', proposalId: 'collect:e2e-hunks:1', batchId: 'b1' })
  return { io, service, partial }
}

describe('部分接受後被掃描補號，復原仍寫回原文', () => {
  it('只多了補號的 id：復原寫回接受前的完整原文（id 一起退掉）', async () => {
    const { io, service, partial } = await acceptFirstHunk()
    expect(partial).toBe(BEFORE.replace('一般建議至少一萬步。', '7,000 步後效益趨緩。'))
    // 掃描補號：id-scan.ts 對沒有編號的 V3 筆記做 writeV3NoteFields(raw, { id })
    io.files[PATH] = writeV3NoteFields(partial, { id: SCAN_ID })
    expect(io.files[PATH]).toContain(`id: ${SCAN_ID}`)
    const result = await service.undoBatch('b1')
    expect(result.status).toBe('undone')
    expect(io.files[PATH]).toBe(BEFORE)
  })

  it('寫入後 Scott 又改了內文（或補號之外還有別的改動）：照舊不覆蓋，回傳比較', async () => {
    const edited = await acceptFirstHunk()
    edited.io.files[PATH] = `${edited.partial}Scott 的補充\n`
    expect((await edited.service.undoBatch('b1')).status).toBe('conflict')
    expect(edited.io.files[PATH]).toBe(`${edited.partial}Scott 的補充\n`)

    const both = await acceptFirstHunk()
    both.io.files[PATH] = writeV3NoteFields(`${both.partial}Scott 的補充\n`, { id: SCAN_ID })
    expect((await both.service.undoBatch('b1')).status).toBe('conflict')
  })

  it('沒有被改過：照常復原', async () => {
    const { io, service } = await acceptFirstHunk()
    expect((await service.undoBatch('b1')).status).toBe('undone')
    expect(io.files[PATH]).toBe(BEFORE)
  })
})

describe('onlyNoteIdAdded', () => {
  it('原本沒有編號、補上編號後剛好等於現在 → true（沒有 frontmatter 的筆記也算）', () => {
    expect(onlyNoteIdAdded(BEFORE, writeV3NoteFields(BEFORE, { id: SCAN_ID }))).toBe(true)
    expect(onlyNoteIdAdded('# 無 frontmatter\n', writeV3NoteFields('# 無 frontmatter\n', { id: SCAN_ID }))).toBe(true)
  })

  it('原本就有編號、現在沒有編號、內容一樣、還有別的改動、刪檔 → false', () => {
    const withId = writeV3NoteFields(BEFORE, { id: SCAN_ID })
    expect(onlyNoteIdAdded(withId, writeV3NoteFields(BEFORE, { id: 'N-20261204-065740-A7K2' }))).toBe(false)
    expect(onlyNoteIdAdded(BEFORE, BEFORE)).toBe(false)
    expect(onlyNoteIdAdded(BEFORE, `${BEFORE}x\n`)).toBe(false)
    expect(onlyNoteIdAdded(BEFORE, writeV3NoteFields(`${BEFORE}x\n`, { id: SCAN_ID }))).toBe(false)
    expect(onlyNoteIdAdded(BEFORE, null)).toBe(false)
    expect(onlyNoteIdAdded(undefined, withId)).toBe(false)
  })
})
