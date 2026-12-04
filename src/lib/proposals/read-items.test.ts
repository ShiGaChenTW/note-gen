// Fork（almanac ALMNC-122.8）：夥伴讀過的內容——記錄、存檔讀回、chip 清單（含已刪除的來源）。
import { describe, expect, it, vi } from 'vitest'
import type { AgentTool } from '@/lib/agent/types'
import {
  MAX_READ_ITEMS,
  buildReadChips,
  classifyNoteRead,
  mergeReadItems,
  parseReadItems,
  readItemsFromDesk,
  readItemsFromToolCall,
  recordToolReads,
  type ReadItem,
} from './read-items'

const daily = { dailyFolder: 'Daily', dailyPattern: 'YYYY-MM-DD' }

describe('classifyNoteRead', () => {
  it('看 frontmatter 認出 MOC 與日誌筆記，每日筆記看路徑', () => {
    expect(classifyNoteRead('A.md', '---\nkind: domain\n---\n# A')).toBe('moc')
    expect(classifyNoteRead('A.md', '---\nid: M-20261101-101010-abcd\n---\n')).toBe('moc')
    expect(classifyNoteRead('Log.md', '---\ntype: log\n---\n')).toBe('journal')
    expect(classifyNoteRead('Daily/2026-12-04.md', undefined, daily)).toBe('journal')
    expect(classifyNoteRead('Notes/2026-12-04.md', undefined, daily)).toBe('note')
    expect(classifyNoteRead('Notes/idea.md', '# idea')).toBe('note')
  })
})

describe('readItemsFromToolCall', () => {
  it('搜尋記下查詢字串', () => {
    expect(readItemsFromToolCall('knowledge_search', { query: '  睡眠 與 記憶 ' }, { ok: true })).toEqual([{ kind: 'search', query: '睡眠 與 記憶' }])
  })

  it('讀筆記：以實際讀到的路徑與內容分類', () => {
    const result = { ok: true, data: { filePath: 'Domains/Sleep.md', content: '---\nkind: domain\n---\n' } }
    expect(readItemsFromToolCall('note_read_file', { filePath: 'Sleep.md' }, result)).toEqual([{ kind: 'moc', path: 'Domains/Sleep.md' }])
    expect(readItemsFromToolCall('note_read_file', { filePath: 'a.md' }, { ok: true })).toEqual([{ kind: 'note', path: 'a.md' }])
  })

  it('批次讀與知識來源（只認 article: 筆記）', () => {
    expect(readItemsFromToolCall('note_read_files_batch', { filePaths: ['a.md', 'Daily/2026-12-01.md'] }, { ok: true }, daily))
      .toEqual([{ kind: 'note', path: 'a.md' }, { kind: 'journal', path: 'Daily/2026-12-01.md' }])
    expect(readItemsFromToolCall('knowledge_read_sources', { requests: [{ sourceKey: 'article:b.md' }, { sourceKey: 'canvas:1' }] }, { ok: true }))
      .toEqual([{ kind: 'note', path: 'b.md' }])
  })

  it('失敗的呼叫與不認得的工具不記', () => {
    expect(readItemsFromToolCall('note_read_file', { filePath: 'a.md' }, { ok: false })).toEqual([])
    expect(readItemsFromToolCall('calendar_read_day', { date: '2026-12-04' }, { ok: true })).toEqual([])
  })
})

describe('mergeReadItems', () => {
  it('去重；同一則筆記後來認出是 MOC 時改成 MOC', () => {
    const merged = mergeReadItems([{ kind: 'note', path: 'a.md' }, { kind: 'search', query: 'x' }], [{ kind: 'moc', path: 'a.md' }, { kind: 'search', query: 'x' }])
    expect(merged).toEqual([{ kind: 'moc', path: 'a.md' }, { kind: 'search', query: 'x' }])
  })

  it('最多記 MAX_READ_ITEMS 項', () => {
    const many: ReadItem[] = Array.from({ length: MAX_READ_ITEMS + 5 }, (_, index) => ({ kind: 'note', path: `${index}.md` }))
    expect(mergeReadItems([], many)).toHaveLength(MAX_READ_ITEMS)
  })
})

describe('readItemsFromDesk', () => {
  it('檯面上的資料源與筆記都算讀過', () => {
    expect(readItemsFromDesk([{ title: '會議逐字稿', sourceId: 'S-1' }, { title: 'A', path: 'A.md' }, { title: '空的' }]))
      .toEqual([{ kind: 'source', sourceId: 'S-1', label: '會議逐字稿' }, { kind: 'note', path: 'A.md' }])
  })
})

describe('recordToolReads', () => {
  it('只包讀取類工具，回傳值不變，成功後記下', async () => {
    const read: AgentTool = { name: 'knowledge_search', title: '', description: '', category: 'note', risk: 'read', inputSchema: {}, execute: async () => ({ ok: true, message: 'found' }) } as unknown as AgentTool
    const write = { ...read, name: 'propose_note_update', risk: 'medium' } as AgentTool
    const onRead = vi.fn()
    const [wrappedRead, wrappedWrite] = recordToolReads([read, write], onRead)
    expect(wrappedWrite).toBe(write)
    await expect(wrappedRead.execute({ query: 'q' }, { runId: 't', context: { userInput: '' } } as never)).resolves.toEqual({ ok: true, message: 'found' })
    expect(onRead).toHaveBeenCalledWith([{ kind: 'search', query: 'q' }])
  })
})

describe('parseReadItems', () => {
  it('不是陣列（舊提案）回傳 undefined；壞掉的項目只丟那一項', () => {
    expect(parseReadItems(undefined)).toBeUndefined()
    expect(parseReadItems('x')).toBeUndefined()
    expect(parseReadItems([])).toEqual([])
    expect(parseReadItems([{ kind: 'note', path: 'a.md' }, { kind: 'note' }, { kind: 'source', sourceId: 'S-1', label: 1 }, null, { kind: 'weird', path: 'b' }]))
      .toEqual([{ kind: 'note', path: 'a.md' }, { kind: 'source', sourceId: 'S-1' }])
  })
})

describe('buildReadChips', () => {
  const items: ReadItem[] = [
    { kind: 'search', query: '睡眠' },
    { kind: 'source', sourceId: 'S-old', label: '逐字稿' },
    { kind: 'source', sourceId: 'S-gone', label: '已刪的網頁' },
    { kind: 'note', path: 'Notes/A.md' },
    { kind: 'moc', path: 'Domains/Sleep.md' },
    { kind: 'journal', path: 'Daily/2026-12-01.md' },
  ]

  it('每項一個 chip 並給總數；資料源打開目前的 id，筆記打開路徑；搜尋不可點', () => {
    const { total, chips } = buildReadChips(items, {
      source: id => id === 'S-old' ? 'S-new' : id === 'S-gone' ? false : undefined,
      note: path => path !== 'Daily/2026-12-01.md',
    })
    expect(total).toBe(6)
    expect(chips.map(chip => [chip.kind, chip.label, chip.missing])).toEqual([
      ['search', '睡眠', false],
      ['source', '逐字稿', false],
      ['source', '已刪的網頁', true],
      ['note', 'A', false],
      ['moc', 'Sleep', false],
      ['journal', '2026-12-01', true],
    ])
    expect(chips[0].target).toBeUndefined()
    expect(chips[1].target).toEqual({ type: 'source', sourceId: 'S-new' })
    expect(chips[3].target).toEqual({ type: 'note', path: 'Notes/A.md' })
  })

  it('已刪除的來源不可點（沒有 target）', () => {
    const { chips } = buildReadChips(items, { source: () => false, note: () => false })
    expect(chips.filter(chip => chip.kind !== 'search').every(chip => chip.missing && !chip.target)).toBe(true)
  })

  it('還沒查到存不存在時先當作在（可點）', () => {
    const { chips } = buildReadChips([{ kind: 'source', sourceId: 'S-1' }], { source: () => undefined, note: () => undefined })
    expect(chips[0]).toMatchObject({ label: 'S-1', missing: false, target: { type: 'source', sourceId: 'S-1' } })
  })
})
