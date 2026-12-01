import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderV3, screen, within } from '@/test/render-v3'
import type { IndexedNote, IndexedTask } from '@/lib/vault-index/index-note'
import { useMainPageOverlay } from '@/lib/sidebar-v3/main-page-overlay'
import useArticleStore from '@/stores/article'
import useDailySettingsStore from '@/stores/daily-settings'
import useVaultIndexStore from '@/stores/vault-index'

const openDailyNote = vi.hoisted(() => vi.fn(async (date: Date) => ({ path: String(date), created: false })))
vi.mock('@/lib/daily/open-daily-note', () => ({
  openDailyNote,
  openAdjacentDailyNote: vi.fn(),
}))

import { JournalPage } from './journal-page'

const FOLDER = '20 Journal/21 Daily'

function task(title: string, done = false): IndexedTask {
  return { line: 0, done, title, due: '', time: '', priority: 'mid', recurrence: '', raw: '' }
}

function note(path: string, extra: Partial<IndexedNote> = {}): IndexedNote {
  return { path, mtime: 0, frontmatter: null, tasks: [], links: [], aliases: [], tags: [], headings: [], blockIds: [], ...extra }
}

function seed(notes: IndexedNote[]) {
  useVaultIndexStore.setState({ notes: new Map(notes.map(entry => [entry.path, entry])), revision: 1 })
}

describe('JournalPage（ALMNC-119.3）', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 30, 10, 0))
    openDailyNote.mockClear()
    useDailySettingsStore.setState({ initialized: true, dailyFolder: FOLDER, dailyPattern: 'YYYYMMDD' })
    useMainPageOverlay.setState({ visible: true, page: 'journal' })
    useArticleStore.setState({ activeFilePath: `${FOLDER}/20261130.md` })
    seed([
      note(`${FOLDER}/20261128.md`, { tasks: [task('VAM M2 審查', true), task('研究圖原生 UAT')] }),
      note(`${FOLDER}/20261130.md`, { frontmatter: { summary: '整理 UAT 總表' } }),
      note(`${FOLDER}/20261129.md`),
      note('30 筆記/卡片盒方法.md'),
    ])
  })

  afterEach(() => {
    vi.useRealTimers()
    useMainPageOverlay.setState({ visible: false, page: null })
    useVaultIndexStore.setState({ notes: new Map(), revision: 0 })
    useArticleStore.setState({ activeFilePath: '' })
  })

  it('沒開日誌頁時不顯示', () => {
    useMainPageOverlay.setState({ visible: true, page: 'todos' })
    renderV3(<JournalPage />)
    expect(screen.queryByRole('region', { name: '日誌' })).toBeNull()
  })

  it('左側日誌清單新→舊，只列日誌資料夾的筆記；開著的那篇標成目前', () => {
    renderV3(<JournalPage />)
    const page = screen.getByRole('region', { name: '日誌' })
    expect(within(page).getByRole('heading', { level: 1, name: '日誌' })).toBeTruthy()
    const rows = within(within(page).getByRole('list', { name: '日誌清單' })).getAllByRole('button')
    expect(rows.map(row => row.textContent)).toEqual([
      '11月30日 · 週一整理 UAT 總表今天',
      '11月29日 · 週日昨天',
      '11月28日 · 週六VAM M2 審查；研究圖原生 UAT11/28 · 待辦 1/2',
    ])
    expect(rows[0].getAttribute('aria-current')).toBe('true')
    expect(rows[1].getAttribute('aria-current')).toBeNull()
  })

  it('月曆標出有日誌的日子', () => {
    renderV3(<JournalPage />)
    const calendar = screen.getByRole('group', { name: '日誌月曆' })
    expect(within(calendar).getByRole('button', { name: '11月28日 週六，有日誌' })).toBeTruthy()
    expect(within(calendar).getByRole('button', { name: '11月27日 週五' })).toBeTruthy()
    expect(within(calendar).getByRole('button', { name: '2026年11月' })).toBeTruthy()
  })

  it('點清單的日期在編輯區打開那天的日誌', async () => {
    const { user } = renderV3(<JournalPage />)
    await user.click(screen.getByRole('button', { name: /^11月28日 · 週六/ }))
    expect(openDailyNote).toHaveBeenCalledOnce()
    expect(openDailyNote).toHaveBeenCalledWith(new Date(2026, 10, 28))
  })

  it('點月曆有日誌的日子直接打開；沒有日誌的日子先問，按「新增這天的日誌」才建立', async () => {
    const { user } = renderV3(<JournalPage />)
    const calendar = screen.getByRole('group', { name: '日誌月曆' })
    await user.click(within(calendar).getByRole('button', { name: '11月29日 週日，有日誌' }))
    expect(openDailyNote).toHaveBeenLastCalledWith(new Date(2026, 10, 29))

    openDailyNote.mockClear()
    await user.click(within(calendar).getByRole('button', { name: '11月27日 週五' }))
    expect(openDailyNote).not.toHaveBeenCalled()
    expect(screen.getByText('11月27日 · 週五 還沒有日誌')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '新增這天的日誌' }))
    expect(openDailyNote).toHaveBeenCalledWith(new Date(2026, 10, 27))
  })

  it('月曆可以換月', async () => {
    const { user } = renderV3(<JournalPage />)
    const calendar = screen.getByRole('group', { name: '日誌月曆' })
    await user.click(within(calendar).getByRole('button', { name: '下個月' }))
    expect(within(calendar).getByRole('button', { name: '2026年12月' })).toBeTruthy()
    await user.click(within(calendar).getByRole('button', { name: '上個月' }))
    await user.click(within(calendar).getByRole('button', { name: '上個月' }))
    expect(within(calendar).getByRole('button', { name: '2026年10月' })).toBeTruthy()
  })

  it('「新增今天的日誌」打開（沒有就建立）今天的日誌；關閉鈕收起日誌頁', async () => {
    const { user } = renderV3(<JournalPage />)
    await user.click(screen.getByRole('button', { name: '新增今天的日誌' }))
    expect(openDailyNote).toHaveBeenCalledWith(new Date(2026, 10, 30))
    await user.click(screen.getByRole('button', { name: '關閉日誌' }))
    expect(useMainPageOverlay.getState().page).toBeNull()
    expect(screen.queryByRole('region', { name: '日誌' })).toBeNull()
  })

  it('沒有任何日誌時顯示空狀態', () => {
    seed([note('30 筆記/卡片盒方法.md')])
    useArticleStore.setState({ activeFilePath: '30 筆記/卡片盒方法.md' })
    renderV3(<JournalPage />)
    expect(screen.getByText('還沒有日誌')).toBeTruthy()
    expect(screen.getByText('11月30日 · 週一 還沒有日誌')).toBeTruthy()
  })
})
