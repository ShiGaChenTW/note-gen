// Fork（almanac ALMNC-122.12）：新視窗的 label 推導、重複打開聚焦、提案視窗送回主視窗執行的約定。
import { describe, expect, it, vi } from 'vitest'
import type { WorkbenchCard } from '@/lib/workbench/cards'
import { canOpenProposalWindow, focusExistingWindow, isProposalWindowSnapshot, proposalWindowLabel, shortHash, windowLabelFor } from './content-windows'
import { createDecideHandler, isDecideRequest } from './proposal-window-protocol'

const TAURI_LABEL = /^[A-Za-z0-9_-]+$/

const card = (over: Partial<WorkbenchCard> = {}): WorkbenchCard => ({
  key: 'collect:item-1:p-1',
  kind: 'proposal',
  group: 'proposal',
  label: 'note',
  verb: 'create',
  title: '新筆記',
  actions: ['accept', 'discuss', 'drop'],
  at: 0,
  decide: { key: 'collect:item-1:p-1' } as WorkbenchCard['decide'],
  ...over,
} as WorkbenchCard)

describe('windowLabelFor', () => {
  it('同一目標永遠得到同一個 label', () => {
    expect(windowLabelFor('proposal', 'collect:a:b')).toBe(windowLabelFor('proposal', 'collect:a:b'))
    expect(proposalWindowLabel('collect:a:b')).toBe(windowLabelFor('proposal', 'collect:a:b'))
  })

  it('只含 Tauri label 接受的安全字元（中文、空白、斜線、冒號都換掉）', () => {
    for (const target of ['collect:a:b', '筆記/日記 2026.md', '../../etc/passwd', '  ', 'a'.repeat(200)]) {
      const label = windowLabelFor('proposal', target)
      expect(label).toMatch(TAURI_LABEL)
      expect(label.startsWith('proposal-')).toBe(true)
      expect(label.length).toBeLessThanOrEqual('proposal-'.length + 32 + 1 + 8)
    }
  })

  it('可讀片段相同的兩個目標也不會撞（雜湊用完整目標）', () => {
    expect(windowLabelFor('proposal', '甲')).not.toBe(windowLabelFor('proposal', '乙'))
    expect(windowLabelFor('proposal', 'a:b')).not.toBe(windowLabelFor('proposal', 'a/b'))
  })

  it('Unicode 正規化後相同的目標得到同一個 label', () => {
    expect(windowLabelFor('p', 'Café')).toBe(windowLabelFor('p', 'Café'))
  })

  it('shortHash 是 8 位十六進位', () => {
    expect(shortHash('')).toMatch(/^[0-9a-f]{8}$/)
    expect(shortHash('collect:a:b')).toMatch(/^[0-9a-f]{8}$/)
  })
})

describe('canOpenProposalWindow', () => {
  it('單一提案可以；批次卡、研究提案、非提案卡不行', () => {
    expect(canOpenProposalWindow(card())).toBe(true)
    expect(canOpenProposalWindow(card({ kind: 'batch', batch: [{} as never, {} as never] }))).toBe(false)
    expect(canOpenProposalWindow(card({ decide: { key: 'r', researchReview: {} } as unknown as WorkbenchCard['decide'] }))).toBe(false)
    expect(canOpenProposalWindow(card({ kind: 'task', decide: undefined }))).toBe(false)
  })
})

describe('isProposalWindowSnapshot', () => {
  it('擋掉壞資料', () => {
    expect(isProposalWindowSnapshot({ version: 1, label: 'proposal-x', card: card(), commanderName: '', openedAt: 1 })).toBe(true)
    expect(isProposalWindowSnapshot({ version: 2, label: 'x', card: card() })).toBe(false)
    expect(isProposalWindowSnapshot({ version: 1, label: 'x' })).toBe(false)
    expect(isProposalWindowSnapshot(null)).toBe(false)
  })
})

describe('focusExistingWindow', () => {
  const windowLike = (label: string) => ({
    label,
    show: vi.fn(async () => undefined),
    unminimize: vi.fn(async () => undefined),
    setFocus: vi.fn(async () => undefined),
  })

  it('同一個 label 已經開著：顯示、取消縮小、聚焦，回 true', async () => {
    const other = windowLike('main')
    const target = windowLike('proposal-x')
    expect(await focusExistingWindow([other, target], 'proposal-x')).toBe(true)
    expect(target.show).toHaveBeenCalled()
    expect(target.unminimize).toHaveBeenCalled()
    expect(target.setFocus).toHaveBeenCalled()
    expect(other.setFocus).not.toHaveBeenCalled()
  })

  it('沒有開著就回 false（呼叫端去開新視窗）', async () => {
    expect(await focusExistingWindow([windowLike('main')], 'proposal-x')).toBe(false)
  })
})

describe('proposal window protocol', () => {
  it('isDecideRequest 只收 accept／drop', () => {
    expect(isDecideRequest({ label: 'p', key: 'k', action: 'accept' })).toBe(true)
    expect(isDecideRequest({ label: 'p', key: 'k', action: 'drop' })).toBe(true)
    expect(isDecideRequest({ label: 'p', key: 'k', action: 'discuss' })).toBe(false)
    expect(isDecideRequest({ key: 'k', action: 'accept' })).toBe(false)
  })

  const deps = (found: WorkbenchCard | null) => ({
    find: vi.fn(() => found),
    accept: vi.fn(async () => undefined),
    drop: vi.fn(async () => undefined),
    record: vi.fn(),
  })

  it('主視窗找得到那張提案：照工作台的動作執行並記復原', async () => {
    const d = deps(card())
    const handle = createDecideHandler(d)
    const reply = await handle({ label: 'proposal-x', key: 'collect:item-1:p-1', action: 'accept' })
    expect(reply).toEqual({ label: 'proposal-x', key: 'collect:item-1:p-1', action: 'accept', outcome: 'done' })
    expect(d.accept).toHaveBeenCalledTimes(1)
    expect(d.drop).not.toHaveBeenCalled()
    expect(d.record).toHaveBeenCalledWith(expect.objectContaining({ key: 'collect:item-1:p-1' }), 'accept', undefined)
  })

  it('略過走 drop', async () => {
    const d = deps(card())
    expect((await createDecideHandler(d)({ label: 'p', key: 'collect:item-1:p-1', action: 'drop' })).outcome).toBe('done')
    expect(d.drop).toHaveBeenCalledTimes(1)
  })

  it('提案已經在別處處理掉（主視窗找不到）：回 gone，不寫入', async () => {
    const d = deps(null)
    expect((await createDecideHandler(d)({ label: 'p', key: 'gone', action: 'accept' })).outcome).toBe('gone')
    expect(d.accept).not.toHaveBeenCalled()
  })

  it('動作被停用或卡片沒有這個動作：回 gone', async () => {
    const disabled = deps(card({ disabledActions: ['accept'] }))
    expect((await createDecideHandler(disabled)({ label: 'p', key: 'k', action: 'accept' })).outcome).toBe('gone')
    const noDrop = deps(card({ actions: ['accept'] }))
    expect((await createDecideHandler(noDrop)({ label: 'p', key: 'k', action: 'drop' })).outcome).toBe('gone')
    expect(disabled.accept).not.toHaveBeenCalled()
    expect(noDrop.drop).not.toHaveBeenCalled()
  })

  it('同一張提案連按兩下只寫一次', async () => {
    let release: () => void = () => undefined
    const d = deps(card())
    d.accept.mockImplementation(() => new Promise<undefined>(resolve => { release = () => resolve(undefined) }))
    const handle = createDecideHandler(d)
    const first = handle({ label: 'p', key: 'collect:item-1:p-1', action: 'accept' })
    const second = await handle({ label: 'p', key: 'collect:item-1:p-1', action: 'accept' })
    expect(second.outcome).toBe('gone')
    release()
    expect((await first).outcome).toBe('done')
    expect(d.accept).toHaveBeenCalledTimes(1)
  })

  it('執行失敗回 failed 帶訊息，不記復原', async () => {
    const d = deps(card())
    d.accept.mockRejectedValue(new Error('寫入失敗'))
    const reply = await createDecideHandler(d)({ label: 'p', key: 'k', action: 'accept' })
    expect(reply.outcome).toBe('failed')
    expect(reply.message).toBe('寫入失敗')
    expect(d.record).not.toHaveBeenCalled()
  })
})
