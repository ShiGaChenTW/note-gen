// Fork（almanac ALMNC-111.4）：日誌頁焦點面板（看今天的日誌時才出現）與本週足跡。
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderV3, screen, waitFor, within } from '@/test/render-v3'
import { useMainPageOverlay } from '@/lib/sidebar-v3/main-page-overlay'
import useArticleStore from '@/stores/article'
import useDailySettingsStore from '@/stores/daily-settings'
import useHomeActivityStore from '@/stores/home-activity'
import useVaultIndexStore from '@/stores/vault-index'

const io = vi.hoisted(() => ({ content: '' as string | null }))
const actions = vi.hoisted(() => ({
  setTodayFocus: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => ({ writes: [{ path: 'p', before: '', after: 'x' }] })),
  stampToday: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => ({ writes: [{ path: 'p', before: '', after: 'x' }] })),
  carryYesterdayTasks: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => ({ writes: [{ path: 'p', before: '', after: 'x' }], moved: 2 })),
  countCarryable: vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => 2),
}))
vi.mock('@/lib/daily/note-io', () => ({ readNote: async () => io.content }))
vi.mock('@/lib/today/today-actions', () => ({
  ...actions,
  quickAddTask: vi.fn(),
  rescheduleTask: vi.fn(),
  scheduleTask: vi.fn(),
  setTaskChecked: vi.fn(),
  undoWrites: vi.fn(),
  StaleTaskError: class StaleTaskError extends Error { path = '' },
}))
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }))

import { JournalFocusPanel } from './journal-focus'
import { JOURNAL_FOOTPRINT_KEY, JournalFootprint } from './journal-footprint'

const FOLDER = '20 Journal/21 Daily'
const TODAY = `${FOLDER}/20261206.md`
const NOTE = [
  '# 20261206',
  '### 唯一要務',
  '- [ ] 交出日誌焦點',
  '### 三件 MIT',
  '- [x] 🔴 寫測試',
  '- [ ] 回信',
  'morning:: done',
].join('\n')

describe('JournalFocusPanel（ALMNC-111.4）', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 6, 9, 0))
    Object.values(actions).forEach(fn => fn.mockClear())
    io.content = NOTE
    useDailySettingsStore.setState({ initialized: true, dailyFolder: FOLDER, dailyPattern: 'YYYYMMDD' })
    useMainPageOverlay.setState({ visible: true, page: 'journal' })
    useArticleStore.setState({ activeFilePath: TODAY })
    useVaultIndexStore.setState({ notes: new Map(), revision: 1 })
  })

  afterEach(() => {
    vi.useRealTimers()
    useMainPageOverlay.setState({ visible: false, page: null })
    useArticleStore.setState({ activeFilePath: '' })
  })

  it('看今天的日誌時顯示唯一要務、三件 MIT 的完成狀態與打卡狀態', async () => {
    renderV3(<JournalFocusPanel />)
    const panel = await screen.findByRole('region', { name: '今日焦點' })
    await waitFor(() => expect(within(panel).getByRole('textbox', { name: '唯一要務' })).toHaveValue('交出日誌焦點'))
    expect(within(panel).getByRole('textbox', { name: '第 1 件 MIT' })).toHaveValue('寫測試')
    expect(within(panel).getByRole('textbox', { name: '第 2 件 MIT' })).toHaveValue('回信')
    expect(within(panel).getByRole('textbox', { name: '第 3 件 MIT' })).toHaveValue('')
    expect(within(panel).getByRole('img', { name: '第 1 件 MIT 已完成' })).toBeInTheDocument()
    expect(within(panel).getByRole('img', { name: '第 2 件 MIT 未完成' })).toBeInTheDocument()
    expect(within(panel).getByRole('group', { name: '三件 MIT · 完成 1 / 2' })).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: '早晨啟動 · 已完成' })).toBeDisabled()
    expect(within(panel).getByRole('button', { name: '整日復盤' })).toBeEnabled()
  })

  it('看其他日期、沒開日誌頁、classic 介面時不顯示', () => {
    useArticleStore.setState({ activeFilePath: `${FOLDER}/20261205.md` })
    const { unmount } = renderV3(<JournalFocusPanel />)
    expect(screen.queryByRole('region', { name: '今日焦點' })).toBeNull()
    unmount()

    useArticleStore.setState({ activeFilePath: TODAY })
    useMainPageOverlay.setState({ visible: true, page: 'todos' })
    const second = renderV3(<JournalFocusPanel />)
    expect(screen.queryByRole('region', { name: '今日焦點' })).toBeNull()
    second.unmount()

    useMainPageOverlay.setState({ visible: true, page: 'journal' })
    renderV3(<JournalFocusPanel />, { mode: 'classic' })
    expect(screen.queryByRole('region', { name: '今日焦點' })).toBeNull()
  })

  it('改唯一要務按 Enter、填第三件 MIT 離開欄位，都寫進今天的日誌', async () => {
    const { user } = renderV3(<JournalFocusPanel />)
    const one = await screen.findByRole('textbox', { name: '唯一要務' })
    await waitFor(() => expect(one).toHaveValue('交出日誌焦點'))
    await user.clear(one)
    await user.type(one, '完成 V3 搬遷{Enter}')
    expect(actions.setTodayFocus).toHaveBeenCalledWith({ kind: 'oneThing' }, '完成 V3 搬遷', expect.any(Date))

    const third = screen.getByRole('textbox', { name: '第 3 件 MIT' })
    await user.type(third, '散步')
    await user.tab()
    expect(actions.setTodayFocus).toHaveBeenLastCalledWith({ kind: 'mit', index: 2 }, '散步', expect.any(Date))
  })

  it('沒改內容就離開欄位不寫；Esc 放棄修改', async () => {
    const { user } = renderV3(<JournalFocusPanel />)
    const one = await screen.findByRole('textbox', { name: '唯一要務' })
    await waitFor(() => expect(one).toHaveValue('交出日誌焦點'))
    await user.click(one)
    await user.tab()
    await user.type(one, '多打的{Escape}')
    await act(async () => { await new Promise(resolve => requestAnimationFrame(resolve)) })
    expect(one).toHaveValue('交出日誌焦點')
    expect(actions.setTodayFocus).not.toHaveBeenCalled()
  })

  it('整日復盤寫 reviewed 標記；昨天有未完成任務時可帶入今天', async () => {
    const { user } = renderV3(<JournalFocusPanel />)
    const panel = await screen.findByRole('region', { name: '今日焦點' })
    await user.click(within(panel).getByRole('button', { name: '整日復盤' }))
    expect(actions.stampToday).toHaveBeenCalledWith('review', expect.any(Date))

    expect(await within(panel).findByText('昨天有 2 項未完成')).toBeInTheDocument()
    await user.click(within(panel).getByRole('button', { name: '帶入今天' }))
    expect(actions.carryYesterdayTasks).toHaveBeenCalledTimes(1)
  })

  it('昨天沒有未完成任務時不顯示帶入提示', async () => {
    actions.countCarryable.mockResolvedValueOnce(0)
    renderV3(<JournalFocusPanel />)
    const panel = await screen.findByRole('region', { name: '今日焦點' })
    await waitFor(() => expect(actions.countCarryable).toHaveBeenCalled())
    expect(within(panel).queryByRole('button', { name: '帶入今天' })).toBeNull()
  })
})

describe('JournalFootprint（ALMNC-111.4）', () => {
  beforeEach(() => {
    window.localStorage.removeItem(JOURNAL_FOOTPRINT_KEY)
    const today = new Date()
    const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    useHomeActivityStore.setState({ log: { days: { [key]: { created: ['a.md'], modified: ['b.md', 'c.md'] } } } })
  })

  it('讀 ActivityTracker 記下的本週足跡；可收合，收合狀態記住', async () => {
    const { user, unmount } = renderV3(<JournalFootprint />)
    const toggle = screen.getByRole('button', { name: '本週足跡' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('img', { name: '寫下 1 · 修改 2 · 重讀 0' })).toBeInTheDocument()

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('img', { name: /寫下/ })).toBeNull()
    unmount()

    renderV3(<JournalFootprint />)
    expect(screen.getByRole('button', { name: '本週足跡' })).toHaveAttribute('aria-expanded', 'false')
  })
})
