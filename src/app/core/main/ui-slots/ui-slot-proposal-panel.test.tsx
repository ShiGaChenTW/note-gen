// Fork（almanac ALMNC-110.2）：夥伴提出的區塊修改預覽——改後畫面與文字差異並排，套用／放棄只回報決定。
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderV3, screen, within } from '@/test/render-v3'
import { useUiSlotStore, type UiSlotProposal } from '@/stores/ui-slots'
import { UiSlotProposalDock } from './ui-slot-proposal-dock'

vi.mock('@/lib/workspace', () => ({ getWorkspaceAbsolutePath: async () => '/vault' }))

const proposal: UiSlotProposal = {
  id: 'p1',
  slotId: 'domain-overview',
  slotName: '領域總覽',
  before: 'root = Page([Paragraph("舊的說明")])',
  after: 'root = Page([Paragraph("待釐清問題先列"), LinkList("常用", [Link("健康", "20 領域/健康.md")])])',
  summary: '先列待釐清問題',
}

afterEach(() => {
  useUiSlotStore.getState().proposal?.settle('discard')
})

async function openProposal() {
  let decision!: Promise<'apply' | 'discard'>
  act(() => { decision = useUiSlotStore.getState().requestDecision(proposal) })
  const panel = await screen.findByRole('region', { name: '區塊修改預覽' })
  return { decision, panel }
}

describe('UiSlotProposalDock', () => {
  it('沒有待決的修改時不顯示', () => {
    renderV3(<UiSlotProposalDock />)
    expect(screen.queryByRole('region', { name: '區塊修改預覽' })).not.toBeInTheDocument()
  })

  it('改後畫面與文字差異並排：畫出新內容，差異標出新增與刪除的行', async () => {
    renderV3(<UiSlotProposalDock />)
    const { panel } = await openProposal()
    expect(within(panel).getByRole('heading', { name: '要改的區塊：領域總覽自訂區塊' })).toBeInTheDocument()
    expect(within(panel).getByText('先列待釐清問題')).toBeInTheDocument()

    const preview = within(panel).getByRole('region', { name: '改後畫面' })
    expect(await within(preview).findByText('待釐清問題先列')).toBeInTheDocument()
    expect(within(preview).getByRole('link', { name: '健康' })).toBeInTheDocument()

    const diff = within(panel).getByRole('list', { name: '文字差異' })
    const lines = within(diff).getAllByRole('listitem').map(item => item.textContent)
    expect(lines).toContain('刪除：− root = Page([Paragraph("舊的說明")])')
    expect(lines).toContain(`新增：+ ${proposal.after}`)
  })

  it('按「套用」回報 apply、預覽收起', async () => {
    const { user } = renderV3(<UiSlotProposalDock />)
    const { decision, panel } = await openProposal()
    await user.click(within(panel).getByRole('button', { name: '套用' }))
    await expect(decision).resolves.toBe('apply')
    expect(screen.queryByRole('region', { name: '區塊修改預覽' })).not.toBeInTheDocument()
  })

  it('按「放棄」回報 discard、預覽收起', async () => {
    const { user } = renderV3(<UiSlotProposalDock />)
    const { decision, panel } = await openProposal()
    await user.click(within(panel).getByRole('button', { name: '放棄' }))
    await expect(decision).resolves.toBe('discard')
    expect(screen.queryByRole('region', { name: '區塊修改預覽' })).not.toBeInTheDocument()
  })

  it('預覽的內容沒過檢查時顯示錯誤（不會走到這裡，保底）', async () => {
    renderV3(<UiSlotProposalDock />)
    act(() => { void useUiSlotStore.getState().requestDecision({ ...proposal, id: 'bad', after: 'root = Page([Unknown("x")])' }) })
    const panel = await screen.findByRole('region', { name: '區塊修改預覽' })
    expect(await within(within(panel).getByRole('region', { name: '改後畫面' })).findByRole('alert')).toBeInTheDocument()
  })
})
