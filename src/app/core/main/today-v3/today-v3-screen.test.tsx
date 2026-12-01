// Fork（almanac ALMNC-113.1）：總覽一欄式——招呼語＋說明句、行程（提案 · 秘書、接受／放棄）、今日誌整理（只有位置與空狀態）、
// 任務三組（每組最多 5、還有 N 件）、狀態三格與連結；沒有「總覽」大標、日期列、專注模式、06–24 時間軸。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderV3, screen, within } from '@/test/render-v3'
import { collectTasks } from '@/lib/vault-index/index-core'
import { indexNote } from '@/lib/vault-index/index-note'
import { buildOverviewSchedule, buildOverviewTasks, summaryInput } from '@/lib/overview/overview'
import type { TaskRef } from '@/lib/vault-index/index-core'
import type { CalendarEvent } from '@/lib/today/today-model'

vi.mock('@tauri-apps/plugin-store', () => ({
  Store: { load: async () => ({ get: async () => undefined, set: vi.fn(), save: vi.fn() }) },
}))

// 2026-12-01 週二 14:20
const NOW = new Date(2026, 11, 1, 14, 20)
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime()
const SLOT_KEY = 'collect:cap1:p1'

const actions = vi.hoisted(() => ({ toggleTask: vi.fn(), openNote: vi.fn(), accept: vi.fn(), reject: vi.fn() }))
const state = vi.hoisted(() => ({ data: null as unknown }))

function fixture({ userName = 'Scott', extraTasks = [] as string[], now = NOW } = {}) {
  const tasks: TaskRef[] = collectTasks([indexNote('Daily/2026-12-01.md', [
    '- [ ] 回覆合約修改 📅 2026-11-28',
    '- [ ] 交 Q4 預算表初稿 📅 2026-12-01 ⏰ 15:00',
    '- [ ] 回覆設計組 📅 2026-12-01',
    '- [ ] 準備週報素材 📅 2026-12-03',
    ...extraTasks,
  ].join('\n'), 1)])
  const events: CalendarEvent[] = [
    { id: 'e1', title: '規格討論', start: at(1, 11), end: at(1, 12), allDay: false, calendar: 'Work' },
    { id: 'e2', title: '設計組週會', start: at(2, 9, 30), end: at(2, 10, 30), allDay: false, calendar: 'Work' },
  ]
  const schedule = buildOverviewSchedule({ now, dailyNote: null, tasks, events, proposals: [{ key: SLOT_KEY, title: '整理 Q4 欄位', time: '15:30' }] })
  const taskView = buildOverviewTasks(tasks, now)
  return {
    now, tasks, todayPath: 'Daily/2026-12-01.md', userName, schedule, taskView,
    summary: summaryInput(schedule, taskView),
    status: { workbench: 4, sources: 5, projects: { active: 3, stale: 1, staleNames: ['報價單改版'] } },
    calendarAccess: 'granted',
  }
}

vi.mock('./use-overview-data', () => ({ useOverviewData: () => state.data }))
vi.mock('../today/use-today-actions', () => ({ useTodayActions: () => ({ busy: new Set(), toggleTask: actions.toggleTask, openNote: actions.openNote }) }))
vi.mock('@/lib/decide/use-decisions', () => ({ useDecisions: () => [{ key: 'collect:cap1:p1', title: '整理 Q4 欄位' }] }))
vi.mock('../decide/decide-parts', () => ({ useDecideActions: () => ({ busy: null, accept: actions.accept, reject: actions.reject }) }))
vi.mock('./composer', () => ({ TodayComposer: () => null }))

const { TodayV3Screen } = await import('./today-v3-screen')
const useWeekOverlay = (await import('@/lib/week/overlay')).useWeekOverlay
const useDecideStore = (await import('@/stores/decide')).default
const useWorkbenchStore = (await import('@/stores/workbench')).default
const useThreadsStore = (await import('@/stores/threads')).default

beforeEach(() => {
  vi.clearAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
  state.data = fixture()
  useWeekOverlay.setState({ visible: false })
  useDecideStore.setState({ visible: false })
  useWorkbenchStore.setState({ tab: 'review' })
  useThreadsStore.setState({ visible: false })
})

describe('總覽：開頭', () => {
  it('沒有「總覽」大標；開頭是小字日期＋招呼語＋固定句型的說明句', () => {
    renderV3(<TodayV3Screen />)
    expect(screen.queryByRole('heading', { name: '總覽' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: '午安，Scott' })).toBeInTheDocument()
    expect(screen.getByText(/12月1日/)).toBeInTheDocument()
    expect(screen.getByText('今天還有 1 個行程，下一個是 15:00 交 Q4 預算表初稿；待辦 4 件，其中 1 件已經逾期。')).toBeInTheDocument()
  })

  it('沒設定使用者名稱只寫招呼語；晚上 18 點後是晚安', () => {
    state.data = fixture({ userName: '', now: new Date(2026, 11, 1, 19, 0) })
    renderV3(<TodayV3Screen />)
    expect(screen.getByRole('heading', { level: 1, name: '晚安' })).toBeInTheDocument()
  })

  it('沒有日期列、專注模式、06–24 時間軸', () => {
    renderV3(<TodayV3Screen />)
    expect(screen.queryByRole('group', { name: /日期列/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /專注/ })).not.toBeInTheDocument()
    expect(screen.queryByText('06')).not.toBeInTheDocument()
    expect(screen.queryByText('每日筆記')).not.toBeInTheDocument()
  })
})

describe('總覽：行程', () => {
  it('清單列出今天剩下的行程、秘書的提案與接下來的行程，有現在線，右側「計畫 ›」進計畫頁', async () => {
    const { user } = renderV3(<TodayV3Screen />)
    const list = screen.getByRole('list', { name: '行程' })
    const rows = within(list).getAllByRole('listitem').map(item => item.textContent)
    expect(rows[0]).toContain('現在')
    expect(rows[1]).toContain('交 Q4 預算表初稿')
    expect(rows[2]).toContain('整理 Q4 欄位')
    expect(rows[2]).toContain('提案 · 秘書')
    expect(rows[3]).toContain('明天 09:30')
    expect(rows[3]).toContain('設計組週會')
    expect(rows.join('')).not.toContain('規格討論') // 已經結束的不列
    await user.click(screen.getByRole('button', { name: /^計畫/ }))
    expect(useWeekOverlay.getState().visible).toBe(true)
  })

  it('提案可直接「接受」／「放棄」', async () => {
    const { user } = renderV3(<TodayV3Screen />)
    await user.click(screen.getByRole('button', { name: '接受「整理 Q4 欄位」' }))
    expect(actions.accept).toHaveBeenCalledWith(expect.objectContaining({ key: SLOT_KEY }))
    await user.click(screen.getByRole('button', { name: '放棄「整理 Q4 欄位」' }))
    expect(actions.reject).toHaveBeenCalledWith(expect.objectContaining({ key: SLOT_KEY }))
  })
})

describe('總覽：今日誌整理', () => {
  it('只有標題、空狀態與「打開日誌 ›」', async () => {
    const { user } = renderV3(<TodayV3Screen />)
    const section = screen.getByRole('region', { name: '今日誌整理' })
    expect(within(section).getByText('指揮官整理好今天的日誌後，會出現在這裡。')).toBeInTheDocument()
    await user.click(within(section).getByRole('button', { name: /打開日誌/ }))
    expect(actions.openNote).toHaveBeenCalledWith('Daily/2026-12-01.md')
  })
})

describe('總覽：任務', () => {
  it('分逾期、今天、7 天內三組，標題右側是今天已完成／總數，勾選沿用寫回', async () => {
    const { user } = renderV3(<TodayV3Screen />)
    const section = screen.getByRole('region', { name: '任務' })
    expect(within(section).getByText('今天 0 / 3')).toBeInTheDocument()
    expect(within(section).getByRole('list', { name: '逾期' })).toHaveTextContent('回覆合約修改')
    expect(within(section).getByRole('list', { name: '逾期' })).toHaveTextContent('逾期 3 天')
    expect(within(section).getAllByRole('checkbox', { name: /完成/ }).length).toBe(4)
    expect(within(section).getByRole('list', { name: '7 天內' })).toHaveTextContent('準備週報素材')
    await user.click(within(section).getByRole('checkbox', { name: '完成「回覆設計組」' }))
    expect(actions.toggleTask).toHaveBeenCalledWith(expect.objectContaining({ title: '回覆設計組' }), true)
    expect(within(section).queryByRole('button', { name: /還有/ })).not.toBeInTheDocument()
  })

  it('每組最多 5 筆，超過顯示「還有 N 件 ›」連到計畫頁', async () => {
    state.data = fixture({ extraTasks: Array.from({ length: 7 }, (_, i) => `- [ ] 今天加 ${i + 1} 📅 2026-12-01`) })
    const { user } = renderV3(<TodayV3Screen />)
    const section = screen.getByRole('region', { name: '任務' })
    expect(within(within(section).getByRole('list', { name: '今天' })).getAllByRole('checkbox')).toHaveLength(5)
    await user.click(within(section).getByRole('button', { name: /還有 4 件/ }))
    expect(useWeekOverlay.getState().visible).toBe(true)
  })
})

describe('總覽：狀態', () => {
  it('三個數字：工作台待審核、資料源未分析、進行中專案（含停滯數），各自點了進對應頁面', async () => {
    const { user } = renderV3(<TodayV3Screen />)
    const section = screen.getByRole('region', { name: '狀態' })
    const buttons = within(section).getAllByRole('button')
    expect(buttons.map(button => button.textContent)).toEqual(['工作台4件待審核', '資料源5件未分析', '進行中專案31 個停滯'])

    await user.click(within(section).getByRole('button', { name: /工作台/ }))
    expect(useDecideStore.getState().visible).toBe(true)
    expect(useWorkbenchStore.getState().tab).toBe('review')

    await user.click(within(section).getByRole('button', { name: /資料源/ }))
    expect(useWorkbenchStore.getState().tab).toBe('sources')

    await user.click(within(section).getByRole('button', { name: /進行中專案/ }))
    expect(useThreadsStore.getState().visible).toBe(true)
  })
})
