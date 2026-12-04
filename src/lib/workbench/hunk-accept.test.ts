// Fork（almanac ALMNC-122.11）：逐段接受——來源換成只含選中段的內容再走整張接受；失敗或退回後換回完整的原提案。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StoreApi } from 'zustand'
import type { DecideItem } from '@/lib/decide/project'
import type { WorkbenchCard } from './cards'

const BEFORE = '甲\n\n乙\n'
const AFTER = '甲改\n\n乙改\n'

const fake = vi.hoisted(() => ({
  acceptCard: vi.fn(),
  drafts: new Map<string, { drafts: Array<Record<string, unknown>> }>(),
  collect: null as unknown as StoreApi<{ items: unknown[] }>,
}))

vi.mock('./actions', () => ({ acceptCard: fake.acceptCard }))
vi.mock('@/lib/agent-tasks', () => ({
  agentTaskCenter: {
    get: (id: string) => fake.drafts.get(id),
    updateDrafts: async (id: string, drafts: Array<Record<string, unknown>>) => { fake.drafts.set(id, { drafts }) },
  },
}))
vi.mock('@/stores/collect', async () => {
  const { create: make } = await import('zustand')
  fake.collect = make(() => ({ items: [] as unknown[] }))
  return { default: fake.collect }
})

const { acceptCardHunks, cardHunkTarget } = await import('./hunk-accept')

type Items = Array<{ id: string, proposals: Array<Record<string, unknown>> }>
const proposalOf = () => (fake.collect.getState() as { items: Items }).items[0].proposals[0]

function collectCard(): WorkbenchCard {
  const decide: DecideItem = {
    key: 'collect:i:p', source: 'collect', kind: 'update', title: 'a.md', origin: '', summary: '', when: '', at: 0,
    preview: { type: 'file', path: 'a.md', diff: null }, duplicates: [], ref: { source: 'collect', itemId: 'i', proposalId: 'p' }, status: 'wait',
    changes: [{ target: 'note', path: 'a.md', before: BEFORE, after: AFTER }],
  }
  return { key: decide.key, kind: 'proposal', group: 'proposal', label: 'note', verb: 'modify', title: 'a', summary: '', at: 0, actions: [], decide }
}

beforeEach(() => {
  fake.acceptCard.mockReset()
  fake.drafts.clear()
  fake.collect.setState({ items: [{ id: 'i', proposals: [{
    id: 'p', kind: 'note', title: 'a', body: '', due: '', time: '', tags: [], status: 'wait',
    change: { toolName: 'note_update_file', args: { filePath: 'a.md', content: AFTER }, kind: 'update', path: 'a.md', content: AFTER, baseContent: BEFORE, summary: '' },
  }] }] })
})

describe('acceptCardHunks', () => {
  it('收集提案：接受時提案只含選中的段，卡片的改動也換成部分內容', async () => {
    fake.acceptCard.mockImplementation(async (card: WorkbenchCard) => {
      expect((proposalOf().change as { content: string, args: { content: string } }).args.content).toBe('甲改\n\n乙\n')
      expect(card.decide?.changes?.[0]?.after).toBe('甲改\n\n乙\n')
      return undefined
    })
    expect(cardHunkTarget(collectCard())?.total).toBe(2)
    await acceptCardHunks(collectCard(), [0])
    expect(fake.acceptCard).toHaveBeenCalledTimes(1)
  })

  it('寫入失敗：換回完整的原提案，錯誤照丟', async () => {
    fake.acceptCard.mockRejectedValue(new Error('CONFLICT'))
    await expect(acceptCardHunks(collectCard(), [1])).rejects.toThrow('CONFLICT')
    expect((proposalOf().change as { content: string }).content).toBe(AFTER)
  })

  it('退回後提案回到等你決定：換回完整的原提案', async () => {
    const undo = vi.fn(async () => {
      fake.collect.setState({ items: [{ id: 'i', proposals: [{ ...proposalOf(), status: 'wait' }] }] })
      return true
    })
    fake.acceptCard.mockImplementation(async () => {
      fake.collect.setState({ items: [{ id: 'i', proposals: [{ ...proposalOf(), status: 'ok' }] }] })
      return undo
    })
    const back = await acceptCardHunks(collectCard(), [1])
    expect((proposalOf().change as { content: string }).content).toBe('甲\n\n乙改\n')
    await back!()
    expect(undo).toHaveBeenCalled()
    expect((proposalOf().change as { content: string }).content).toBe(AFTER)
    expect(proposalOf().status).toBe('wait')
  })

  it('任務中心的草稿：草稿內容與工具參數換成部分內容', async () => {
    fake.drafts.set('t', { drafts: [{ id: 'd', toolName: 'note_update_file', kind: 'update', path: 'a.md', args: { filePath: 'a.md', content: AFTER }, content: AFTER, baseContent: BEFORE, state: 'pending', summary: '' }] })
    const card = collectCard()
    const decide: DecideItem = { ...card.decide!, key: 'draft:t:d', source: 'draft', ref: { source: 'draft', taskId: 't', draftId: 'd' } }
    fake.acceptCard.mockImplementation(async () => {
      expect(fake.drafts.get('t')?.drafts[0]).toMatchObject({ content: '甲改\n\n乙\n', args: { filePath: 'a.md', content: '甲改\n\n乙\n' } })
      return undefined
    })
    await acceptCardHunks({ ...card, key: decide.key, decide }, [0])
    expect(fake.acceptCard).toHaveBeenCalledTimes(1)
  })

  it('不能逐段審核的卡丟錯（呼叫端照整張接受）', async () => {
    const card = collectCard()
    await expect(acceptCardHunks({ ...card, decide: { ...card.decide!, changes: [] } }, [0])).rejects.toThrow('hunk review unavailable')
  })
})

