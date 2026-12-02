// Fork（almanac ALMNC-113.1）：總覽一欄式——招呼語＋說明句、行程（提案 · 秘書、接受／放棄）、今日誌整理（ALMNC-113.2）、
// 任務三組（每組最多 5、還有 N 件）、狀態三格與連結；沒有「總覽」大標、日期列、專注模式、06–24 時間軸。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderV3, screen, within } from '@/test/render-v3'
import { collectTasks } from '@/lib/vault-index/index-core'
import { indexNote } from '@/lib/vault-index/index-note'
import { buildOverviewSchedule, buildOverviewTasks, summaryInput } from '@/lib/overview/overview'
import type { TaskRef } from '@/lib/vault-index/index-core'
import type { CalendarEvent } from '@/lib/today/today-model'
import { digestFingerprint, type DigestEntry } from '@/lib/overview/journal-digest'

vi.mock('@tauri-apps/plugin-store', () => ({
  Store: { load: async () => ({ get: async () => undefined, set: vi.fn(), save: vi.fn() }) },
}))

// 2026-12-01 週二 14:20
const NOW = new Date(2026, 11, 1, 14, 20)
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime()
const SLOT_KEY = 'collect:cap1:p1'

const actions = vi.hoisted(() => ({ toggleTask: vi.fn(), openNote: vi.fn(), accept: vi.fn(), reject: vi.fn(), openDailyNote: vi.fn(), refresh: vi.fn(async () => {}) }))
const state = vi.hoisted(() => ({ data: null as unknown }))

const JOURNAL = [
  '# 2026-12-01',
  '',
  '早上跟設計組對了報價單欄位。',
  '',
  '下午規格討論卡在權限要不要分兩層。',
  '',
  '要記得回覆合約修改。',
  '',
  '晚上把週報素材整理了一半。',
].join('\n')

function fixture({ userName = 'Scott', extraTasks = [] as string[], now = NOW, journalContent = JOURNAL as string | null } = {}) {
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
    now, tasks, todayPath: 'Daily/2026-12-01.md', journalContent, workspace: '/vault', userName, schedule, taskView,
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
vi.mock('@/lib/daily/open-daily-note', () => ({ openDailyNote: actions.openDailyNote }))

const { TodayV3Screen } = await import('./today-v3-screen')
const useWeekOverlay = (await import('@/lib/week/overlay')).useWeekOverlay
const useDecideStore = (await import('@/stores/decide')).default
const useWorkbenchStore = (await import('@/stores/workbench')).default
const useThreadsStore = (await import('@/stores/threads')).default
const useJournalDigestStore = (await import('@/lib/overview/journal-digest-store')).default
const useHomeStore = (await import('@/stores/home')).default

const DIGEST: DigestEntry = {
  kind: 'ok', date: '2026-12-01', path: 'Daily/2026-12-01.md', fingerprint: digestFingerprint(JOURNAL), at: new Date(2026, 11, 1, 14, 5).getTime(), commander: 'Mia',
  happened: ['跟設計組對齊了報價單欄位。', '週報素材整理了一半。'],
  pending: ['權限要不要分兩層還沒定。'],
}

function setDigest(entry: DigestEntry | null) {
  useJournalDigestStore.setState({ workspace: '/vault', date: '2026-12-01', entry, running: false, refresh: actions.refresh })
}

beforeEach(() => {
  vi.clearAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
  state.data = fixture()
  useWeekOverlay.setState({ visible: false })
  useDecideStore.setState({ visible: false })
  useWorkbenchStore.setState({ tab: 'review' })
  useThreadsStore.setState({ visible: false })
  setDigest(DIGEST)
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

  it('ALMNC-114：名字很長時招呼語單行截斷，不換行', () => {
    const long = '名'.repeat(40)
    state.data = fixture({ userName: long })
    renderV3(<TodayV3Screen />)
    const heading = screen.getByRole('heading', { level: 1, name: `午安，${long}` })
    expect(heading).toHaveClass('truncate')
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
  it('清單列出今天剩下的行程、秘書的提案與接下來的行程，有現在線，右側「行事曆 ›」進行事曆頁', async () => {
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
    await user.click(screen.getByRole('button', { name: /^行事曆/ }))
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
  it('顯示「本名 · 指揮官 整理於 HH:MM」與兩組條列；打開總覽不會重跑', () => {
    renderV3(<TodayV3Screen />)
    const section = screen.getByRole('region', { name: '今日誌整理' })
    expect(within(section).getByText('Mia · 指揮官 整理於 14:05')).toBeInTheDocument()
    expect(within(section).getByRole('list', { name: '發生了什麼' })).toHaveTextContent('跟設計組對齊了報價單欄位。')
    expect(within(within(section).getByRole('list', { name: '發生了什麼' })).getAllByRole('listitem')).toHaveLength(2)
    expect(within(section).getByRole('list', { name: '卡住或還沒定的事' })).toHaveTextContent('權限要不要分兩層還沒定。')
    expect(within(section).queryByText('有新內容')).not.toBeInTheDocument()
    // 條列不是任務：沒有勾選框
    expect(within(section).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(actions.refresh).not.toHaveBeenCalled()
  })

  it('日誌正文和整理時不一樣：標「有新內容」', () => {
    state.data = fixture({ journalContent: `${JOURNAL}\n\n傍晚決定把發表會延到下週。` })
    renderV3(<TodayV3Screen />)
    expect(within(screen.getByRole('region', { name: '今日誌整理' })).getByText('有新內容')).toBeInTheDocument()
  })

  it('ALMNC-117：只改 frontmatter 或勾完成任務，不標「有新內容」', () => {
    state.data = fixture({ journalContent: `---\nid: N-1\n---\n${JOURNAL}` })
    const { unmount } = renderV3(<TodayV3Screen />)
    expect(within(screen.getByRole('region', { name: '今日誌整理' })).queryByText('有新內容')).not.toBeInTheDocument()
    unmount()
    const withTask = `${JOURNAL}\n- [ ] 回覆設計組 📅 2026-12-01`
    setDigest({ ...DIGEST, fingerprint: digestFingerprint(withTask) })
    state.data = fixture({ journalContent: withTask.replace('- [ ] 回覆設計組 📅 2026-12-01', '- [x] 回覆設計組 📅 2026-12-01 ✅ 2026-12-01') })
    renderV3(<TodayV3Screen />)
    expect(within(screen.getByRole('region', { name: '今日誌整理' })).queryByText('有新內容')).not.toBeInTheDocument()
  })

  it('「重新整理」手動觸發（不是去抖的 auto）', async () => {
    const { user } = renderV3(<TodayV3Screen />)
    await user.click(within(screen.getByRole('region', { name: '今日誌整理' })).getByRole('button', { name: '重新整理' }))
    expect(actions.refresh).toHaveBeenCalledOnce()
    expect(actions.refresh.mock.calls[0]).toEqual([expect.not.objectContaining({ auto: true })])
  })

  it('整理中：按鈕停用並顯示「整理中…」', () => {
    useJournalDigestStore.setState({ running: true })
    renderV3(<TodayV3Screen />)
    expect(screen.getByRole('button', { name: '整理中…' })).toBeDisabled()
  })

  it('沒設定模型：一行小字說明，退回日誌最後 3 段原文', () => {
    setDigest({ kind: 'error', reason: 'noModel', date: '2026-12-01', path: 'Daily/2026-12-01.md', fingerprint: digestFingerprint(JOURNAL), at: 1 })
    renderV3(<TodayV3Screen />)
    const section = screen.getByRole('region', { name: '今日誌整理' })
    expect(within(section).getByText('還沒設定模型，先顯示日誌最後 3 段原文。')).toBeInTheDocument()
    const paragraphs = within(within(section).getByRole('list', { name: '日誌最後 3 段原文' })).getAllByRole('listitem').map(item => item.textContent)
    expect(paragraphs).toEqual(['下午規格討論卡在權限要不要分兩層。', '要記得回覆合約修改。', '晚上把週報素材整理了一半。'])
  })

  it('呼叫失敗：說明原因，同樣退回原文', () => {
    setDigest({ kind: 'error', reason: 'failed', date: '2026-12-01', path: 'Daily/2026-12-01.md', fingerprint: digestFingerprint(JOURNAL), at: 1 })
    renderV3(<TodayV3Screen />)
    expect(screen.getByText('指揮官這次沒整理成功，先顯示日誌最後 3 段原文。')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: '日誌最後 3 段原文' })).toHaveTextContent('晚上把週報素材整理了一半。')
  })

  it('別天的快取不顯示：當作還沒整理，退回原文', () => {
    setDigest({ ...DIGEST, date: '2026-11-30', path: 'Daily/2026-11-30.md' })
    renderV3(<TodayV3Screen />)
    expect(screen.getByText('指揮官還沒整理今天的日誌，先顯示最後 3 段原文。')).toBeInTheDocument()
    expect(screen.queryByText('Mia · 指揮官 整理於 14:05')).not.toBeInTheDocument()
  })

  it('當天沒有日誌：空狀態＋「開始寫」打開（建立）今天的日誌', async () => {
    state.data = fixture({ journalContent: null })
    useHomeStore.setState({ visible: true })
    const { user } = renderV3(<TodayV3Screen />)
    const section = screen.getByRole('region', { name: '今日誌整理' })
    expect(within(section).getByText('今天還沒寫日誌。')).toBeInTheDocument()
    expect(within(section).queryByText('Mia · 指揮官 整理於 14:05')).not.toBeInTheDocument()
    await user.click(within(section).getByRole('button', { name: /開始寫/ }))
    expect(actions.openDailyNote).toHaveBeenCalledWith(NOW)
    expect(useHomeStore.getState().visible).toBe(false)
  })

  it('「打開日誌 ›」打開今天的日誌', async () => {
    const { user } = renderV3(<TodayV3Screen />)
    await user.click(within(screen.getByRole('region', { name: '今日誌整理' })).getByRole('button', { name: /打開日誌/ }))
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

  it('每組最多 5 筆，超過顯示「還有 N 件 ›」連到行事曆頁', async () => {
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

  it('ALMNC-115：先切到「最近」，從總覽點「進行中專案」仍切回依專案分組；直接打開對話頁不改分組', async () => {
    useThreadsStore.getState().setMode('recent')
    useThreadsStore.getState().show()
    expect(useThreadsStore.getState().mode).toBe('recent')

    const { user } = renderV3(<TodayV3Screen />)
    const section = screen.getByRole('region', { name: '狀態' })
    await user.click(within(section).getByRole('button', { name: /進行中專案/ }))
    expect(useThreadsStore.getState().mode).toBe('project')
    expect(useThreadsStore.getState().visible).toBe(true)
  })
})
