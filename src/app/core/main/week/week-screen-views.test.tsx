// ALMNC-119.2：行事曆頁的四種視圖、帶數量的篩選分頁、搜尋、點卡片開詳情面板、在面板接受秘書提案。
// 只用 ARIA role 與可見文字查詢；不 mock Radix。mock 的是 Tauri I/O 邊界（行事曆讀取、store.json、接受提案的寫入）。
import { act } from 'react'
import { fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dailyNotePath } from '@/lib/daily/format'
import { acceptDecision } from '@/lib/decide/actions'
import type { DecideItem } from '@/lib/decide/project'
import { SlotUnavailable } from '@/lib/timeslots/apply'
import { loadCalendarWeek } from '@/lib/week/calendar'
import { useWeekOverlay } from '@/lib/week/overlay'
import { useCalendarViewStore } from '@/lib/week/view'
import { indexNote } from '@/lib/vault-index/index-note'
import useCollectStore, { type CaptureItem } from '@/stores/collect'
import useDailySettingsStore from '@/stores/daily-settings'
import useVaultIndexStore from '@/stores/vault-index'
import { renderV3, screen, within } from '@/test/render-v3'
import { WeekScreen } from './week-screen'

const saved = vi.hoisted(() => ({ values: new Map<string, unknown>() }))
vi.mock('@tauri-apps/plugin-store', () => ({
  Store: { load: async () => ({
    get: async (key: string) => saved.values.get(key),
    set: async (key: string, value: unknown) => { saved.values.set(key, value) },
    save: async () => undefined,
  }) },
}))
vi.mock('@/lib/week/calendar', () => ({ loadCalendarWeek: vi.fn(), requestCalendarWeekAccess: vi.fn() }))
vi.mock('@/lib/decide/actions', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/decide/actions')>(),
  refreshJournal: async () => undefined,
  acceptDecision: vi.fn(),
  rejectDecision: vi.fn(),
}))
const decisions = vi.hoisted(() => ({ items: [] as unknown[] }))
vi.mock('@/lib/decide/use-decisions', () => ({ useDecisions: () => decisions.items }))

const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute)
const NOTE = dailyNotePath(at(18, 0))
const SLOT_KEY = 'collect:cap1:p1'
const event = (id: string, title: string, start: Date, end: Date, allDay = false) => ({ id, title, start: start.getTime(), end: end.getTime(), allDay, calendar: 'Work' })
const EVENTS = [
  event('review', 'Product review', at(18, 10), at(18, 11)),
  event('uat', 'UAT cutoff', at(17, 0), at(18, 0), true),
  ...['A', 'B', 'C', 'D'].map(name => event(`crunch${name}`, `Crunch ${name}`, at(19, 15), at(19, 16))),
]

function seedProposal() {
  const item = {
    id: 'cap1', createdAt: at(18, 8).getTime(), state: 'ready', input: { kind: 'text', text: '' },
    proposals: [{ id: 'p1', kind: 'event', status: 'wait', title: 'Write report', body: '', due: '2026-11-18', time: '14:00', tags: [], slot: { workspace: '', path: NOTE, line: 1, raw: '- [ ] Write report' } }],
  } as unknown as CaptureItem
  useCollectStore.setState({ items: [item] })
  decisions.items = [{ key: SLOT_KEY, ref: { source: 'collect', itemId: 'cap1', proposalId: 'p1' }, title: 'Write report', source: 'collect', status: 'wait' } as unknown as DecideItem]
}

function proposalTime() {
  return useCollectStore.getState().items[0].proposals[0].time
}

async function openCalendar() {
  const rendered = renderV3(<WeekScreen />)
  await act(async () => useWeekOverlay.getState().show())
  await screen.findByRole('tablist', { name: '篩選' })
  return rendered
}

beforeEach(() => {
  vi.setSystemTime(at(18, 9))
  saved.values.clear()
  vi.mocked(loadCalendarWeek).mockReset().mockResolvedValue({ access: 'granted', events: EVENTS })
  vi.mocked(acceptDecision).mockReset()
  decisions.items = []
  useCollectStore.setState({ items: [] })
  useCalendarViewStore.setState({ view: 'week', loaded: false })
  useWeekOverlay.getState().hide()
  useDailySettingsStore.setState({ initialized: true })
  useVaultIndexStore.getState().replaceAll(new Map())
  useVaultIndexStore.getState().upsert([indexNote(NOTE, '- [ ] Draft budget ⏰ 14:00', 1)])
  useVaultIndexStore.getState().setStatus('ready')
})

afterEach(() => {
  vi.useRealTimers()
})

describe('行事曆頁：篩選分頁與搜尋', () => {
  it('頁首有標題、說明與帶數量的全部／事件／待辦事項／提案分頁，切分頁只留下那一種卡片', async () => {
    seedProposal()
    const { user } = await openCalendar()

    expect(screen.getByRole('heading', { name: '行事曆' })).toBeInTheDocument()
    expect(screen.getByText('事件、有時間的待辦事項，以及夥伴排進來的提案。')).toBeInTheDocument()
    expect(await screen.findByRole('tab', { name: /^全部\s*8$/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: /^事件\s*6$/ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /^待辦事項\s*1$/ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /^提案\s*1$/ })).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /^提案/ }))
    expect(screen.getByRole('button', { name: /^提案：.*Write report/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Product review/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Draft budget/ })).not.toBeInTheDocument()
  })

  it('搜尋會一起改分頁的數量', async () => {
    const { user } = await openCalendar()
    await screen.findByRole('tab', { name: /^全部\s*7$/ })

    await user.type(screen.getByRole('searchbox', { name: '搜尋行事曆' }), 'budget')
    expect(screen.getByRole('tab', { name: /^全部\s*1$/ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /^事件\s*0$/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^待辦事項：.*Draft budget/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Product review/ })).not.toBeInTheDocument()
  })
})

describe('行事曆頁：週視圖', () => {
  it('有全天列、今天欄標示與現在時間；四種卡片的名稱分得出種類，已完成的另外標示', async () => {
    useVaultIndexStore.getState().upsert([indexNote(NOTE, '- [ ] Draft budget ⏰ 14:00\n- [x] Send invoice ⏰ 16:00', 2)])
    seedProposal()
    await openCalendar()

    const allDay = await screen.findByRole('list', { name: /^全天 2026-11-17$/ })
    expect(within(allDay).getByRole('button', { name: /^事件：全天 · UAT cutoff/ })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '現在 09:00' })).toBeInTheDocument()
    expect(screen.getByText('18', { selector: 'time' }).parentElement).toHaveAttribute('aria-current', 'date')
    expect(screen.getByRole('button', { name: /^事件：10:00–11:00 · Product review/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^待辦事項：14:00–14:30 · Draft budget/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^提案：14:00–14:30 · Write report/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^已完成：16:00–16:30 · Send invoice/ })).toBeInTheDocument()
  })

  it('同時段重疊的卡片不互相遮住：放不下的收成「+N」，點開可以選到每一張', async () => {
    const { user } = await openCalendar()

    const more = await screen.findByRole('button', { name: '另有 3 項同時段，展開' })
    expect(screen.getByRole('button', { name: /^事件：15:00–16:00 · Crunch A/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Crunch C/ })).not.toBeInTheDocument()

    await user.click(more)
    await user.click(await screen.findByRole('button', { name: /^事件：15:00–16:00 · Crunch C/ }))
    expect(await screen.findByRole('complementary', { name: '事件詳情' })).toHaveTextContent('Crunch C')
  })
})

describe('行事曆頁：月、日、事件視圖', () => {
  it('切換視圖保留目前日期；前後切換依視圖走一週、一天或一個月', async () => {
    const { user } = await openCalendar()
    const range = await screen.findByLabelText(/^日期範圍/)
    expect(range).toHaveTextContent('11/16–22')

    await user.click(screen.getByRole('button', { name: '下一週' }))
    expect(range).toHaveTextContent('11/23–29')

    await user.click(screen.getByRole('button', { name: '日' }))
    expect(screen.getByLabelText(/^日期範圍/)).toHaveTextContent('25')
    await user.click(screen.getByRole('button', { name: '後一天' }))
    expect(screen.getByLabelText(/^日期範圍/)).toHaveTextContent('26')

    await user.click(screen.getByRole('button', { name: '月' }))
    expect(screen.getByLabelText(/^日期範圍/)).toHaveTextContent('2026年11月')
    await user.click(screen.getByRole('button', { name: '下個月' }))
    expect(screen.getByLabelText(/^日期範圍/)).toHaveTextContent('2026年12月')

    await user.click(screen.getByRole('button', { name: '事件' }))
    expect(screen.getByLabelText(/^日期範圍/)).toHaveTextContent('12/21–27')
    await user.click(screen.getByRole('button', { name: '今天' }))
    expect(screen.getByLabelText(/^日期範圍/)).toHaveTextContent('11/16–22')
  })

  it('月視圖每天列前幾筆，其餘收進「+N」；點日期切到那一天的日視圖', async () => {
    const { user } = await openCalendar()
    await user.click(await screen.findByRole('button', { name: '月' }))

    const day = await screen.findByRole('region', { name: /^11月19日.*，4 項$/ })
    expect(within(day).getAllByRole('button', { name: /^事件：/ })).toHaveLength(2)
    await user.click(within(day).getByRole('button', { name: /另有 2 項，展開$/ }))
    await user.click(await screen.findByRole('button', { name: /^事件：15:00–16:00 · Crunch D/ }))
    expect(await screen.findByRole('complementary', { name: '事件詳情' })).toHaveTextContent('Crunch D')

    await user.click(within(day).getByRole('button', { name: /^看這一天：/ }))
    expect(screen.getByLabelText(/^日期範圍/)).toHaveTextContent('19')
    expect(screen.getByRole('button', { name: '日', pressed: true })).toBeInTheDocument()
  })

  it('事件視圖依日期分組列出，點一筆開詳情', async () => {
    const { user } = await openCalendar()
    await user.click(await screen.findByRole('button', { name: '事件' }))

    const group = await screen.findByRole('region', { name: /^11月18日/ })
    expect(within(group).getByText('今天')).toBeInTheDocument()
    await user.click(within(group).getByRole('button', { name: /^事件：10:00–11:00 · Product review/ }))
    expect(await screen.findByRole('complementary', { name: '事件詳情' })).toBeInTheDocument()
  })

  it('視圖選擇存在 store.json，重開後還在', async () => {
    const first = await openCalendar()
    await first.user.click(await screen.findByRole('button', { name: '月' }))
    expect(saved.values.get('calendarView')).toBe('month')
    first.unmount()
    act(() => useWeekOverlay.getState().hide())

    useCalendarViewStore.setState({ view: 'week', loaded: false })
    await openCalendar()
    expect(await screen.findByRole('button', { name: '月', pressed: true })).toBeInTheDocument()
  })
})

describe('行事曆頁：詳情面板', () => {
  it('點卡片打開面板，Esc 先收面板、頁面留著', async () => {
    const { user } = await openCalendar()
    await user.click(await screen.findByRole('button', { name: /^事件：10:00–11:00 · Product review/ }))

    const panel = await screen.findByRole('complementary', { name: '事件詳情' })
    expect(within(panel).getByText('Product review')).toBeInTheDocument()
    expect(within(panel).getByText('行事曆事件在這裡只讀，要修改請到行事曆 App。')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('complementary', { name: '事件詳情' })).not.toBeInTheDocument()
    expect(useWeekOverlay.getState().visible).toBe(true)
  })

  it('提案卡：面板並排「秘書提案」與「你確認的」，改時間後接受，變成一般的待辦事項卡', async () => {
    seedProposal()
    let seen = ''
    vi.mocked(acceptDecision).mockImplementation(async () => {
      seen = proposalTime()
      useCollectStore.setState(state => ({ items: state.items.map(item => ({ ...item, proposals: item.proposals.map(proposal => ({ ...proposal, status: 'ok' as const })) })) }))
      useVaultIndexStore.getState().upsert([indexNote(NOTE, '- [ ] Draft budget ⏰ 14:00\n- [ ] Write report 📅 2026-11-18 ⏰ 15:00', 2)])
      decisions.items = []
      return {}
    })
    const { user } = await openCalendar()
    await user.click(await screen.findByRole('button', { name: /^提案：14:00–14:30 · Write report/ }))

    const panel = await screen.findByRole('complementary', { name: '事件詳情' })
    const proposal = within(panel).getByRole('region', { name: '秘書提案' })
    const confirmed = within(panel).getByRole('region', { name: '你確認的' })
    expect(proposal).toHaveTextContent('14:00–14:30')
    expect(confirmed).toHaveTextContent('14:00–14:30')
    expect(within(panel).getByText('秘書提案中')).toBeInTheDocument()

    await user.click(within(panel).getByRole('button', { name: '改時間' }))
    fireEvent.change(within(panel).getByLabelText('開始時間'), { target: { value: '15:00' } })
    expect(confirmed).toHaveTextContent('15:00–15:30')
    expect(proposal).toHaveTextContent('14:00–14:30')

    await user.click(within(panel).getByRole('button', { name: '接受' }))
    expect(acceptDecision).toHaveBeenCalledTimes(1)
    expect(seen).toBe('15:00')
    const next = await screen.findByRole('complementary', { name: '事件詳情' })
    expect(await within(next).findByText('已排定')).toBeInTheDocument()
    expect(within(next).getByRole('button', { name: '標記完成' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^待辦事項：15:00–15:30 · Write report/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^提案：/ })).not.toBeInTheDocument()
  })

  it('接受沒成功（時段已無法使用）：提案留著，改過的時間還原成秘書提的', async () => {
    seedProposal()
    vi.mocked(acceptDecision).mockRejectedValue(new SlotUnavailable())
    const { user } = await openCalendar()
    await user.click(await screen.findByRole('button', { name: /^提案：14:00–14:30 · Write report/ }))

    const panel = await screen.findByRole('complementary', { name: '事件詳情' })
    await user.click(within(panel).getByRole('button', { name: '改時間' }))
    fireEvent.change(within(panel).getByLabelText('開始時間'), { target: { value: '15:00' } })
    await user.click(within(panel).getByRole('button', { name: '接受' }))

    expect(acceptDecision).toHaveBeenCalledTimes(1)
    expect(proposalTime()).toBe('14:00')
    expect(screen.getByRole('button', { name: /^提案：14:00–14:30 · Write report/ })).toBeInTheDocument()
  })
})
