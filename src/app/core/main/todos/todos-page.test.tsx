// Fork（almanac ALMNC-119.4）：待辦事項頁——分組順序、副標未完成數＝側欄徽章的算法、勾選與改日期寫回、顯示已完成、搜尋、點任務開筆記。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderV3, screen, within } from '@/test/render-v3'
import { indexNote } from '@/lib/vault-index/index-note'
import { buildNav } from '@/lib/sidebar-v3/nav'
import { useMainPageOverlay } from '@/lib/sidebar-v3/main-page-overlay'
import useVaultIndexStore, { selectAllTasks } from '@/stores/vault-index'

vi.mock('@tauri-apps/plugin-store', () => ({
  Store: { load: async () => ({ get: async () => undefined, set: vi.fn(), save: vi.fn() }) },
}))

const actions = vi.hoisted(() => ({
  toggleTask: vi.fn(),
  reschedule: vi.fn(),
  setActiveFilePath: vi.fn(async () => {}),
  revealInFileTree: vi.fn(async () => {}),
}))
vi.mock('../today/use-today-actions', () => ({
  useTodayActions: () => ({ busy: new Set<string>(), toggleTask: actions.toggleTask, reschedule: actions.reschedule }),
}))
vi.mock('@/lib/daily/note-io', () => ({ revealInFileTree: actions.revealInFileTree }))
vi.mock('@/stores/article', () => ({
  default: Object.assign(() => undefined, { getState: () => ({ setActiveFilePath: actions.setActiveFilePath }) }),
}))

const { TodosPage } = await import('./todos-page')

// 2026-12-02 週三 10:00
const NOW = new Date(2026, 11, 2, 10, 0)

const DAILY = [
  '- [ ] 整理上週發票 📅 2026-12-01',
  '- [ ] 回覆設計組的報價 📅 2026-12-02 ⏰ 15:00',
  '- [ ] 準備週報素材 📅 2026-12-04',
  '- [ ] 規劃明年預算 📅 2026-12-30',
  '- [ ] 買咖啡豆',
  '- [x] 寄出合約 📅 2026-12-02 ✅ 2026-12-02',
].join('\n')

function headings() {
  return screen.getAllByRole('heading', { level: 2 }).map(node => node.textContent)
}

beforeEach(() => {
  vi.setSystemTime(NOW)
  actions.toggleTask.mockReset()
  actions.reschedule.mockReset()
  actions.setActiveFilePath.mockClear()
  useMainPageOverlay.setState({ visible: true, page: 'todos' })
  const store = useVaultIndexStore.getState()
  store.replaceAll(new Map())
  store.upsert([indexNote('Daily/2026-12-02.md', DAILY, 1), indexNote('Projects/報價單改版.md', '- [ ] 寄出新版報價 📅 2026-12-03', 1)])
  store.setStatus('ready')
})

describe('TodosPage', () => {
  it('依序列出逾期、今天、7 天內、之後、沒有日期；已完成預設不列', () => {
    renderV3(<TodosPage />)
    expect(headings()).toEqual(['逾期', '今天', '7 天內', '之後', '沒有日期'])
    const overdue = screen.getByRole('list', { name: '逾期' })
    expect(within(overdue).getByText('整理上週發票')).toBeInTheDocument()
    expect(screen.queryByText('寄出合約')).not.toBeInTheDocument()
    expect(screen.getByRole('list', { name: '7 天內' }).textContent).toMatch(/寄出新版報價.*準備週報素材/)
  })

  it('副標的未完成數＝側欄「待辦事項」徽章（同一個索引、同一種算法），逾期數一併標出', () => {
    renderV3(<TodosPage />)
    const badge = buildNav({
      decideCount: 0,
      todoCount: selectAllTasks(useVaultIndexStore.getState()).filter(task => !task.done).length,
      visibility: { home: false, decide: false, collect: false, inbox: false, week: false, mainPage: 'todos' },
    }).find(row => row.key === 'todos')!.count
    expect(badge).toBe(6)
    expect(screen.getByText(`${badge} 項未完成，其中 1 項逾期`)).toBeInTheDocument()
  })

  it('勾選一列呼叫寫回（完成）；已完成的列取消勾選呼叫寫回（未完成）', async () => {
    const { user } = renderV3(<TodosPage />)
    await user.click(screen.getByRole('checkbox', { name: '完成「整理上週發票」' }))
    expect(actions.toggleTask).toHaveBeenCalledOnce()
    expect(actions.toggleTask.mock.calls[0][0]).toMatchObject({ path: 'Daily/2026-12-02.md', title: '整理上週發票' })
    expect(actions.toggleTask.mock.calls[0][1]).toBe(true)

    await user.click(screen.getByRole('switch', { name: '顯示已完成' }))
    await user.click(screen.getByRole('checkbox', { name: '取消完成「寄出合約」' }))
    expect(actions.toggleTask.mock.calls[1][1]).toBe(false)
  })

  it('「顯示已完成」切換：多一組「已完成」，關掉就收起；未完成數不變', async () => {
    const { user } = renderV3(<TodosPage />)
    const toggle = screen.getByRole('switch', { name: '顯示已完成' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    await user.click(toggle)
    expect(headings().at(-1)).toBe('已完成')
    expect(within(screen.getByRole('list', { name: '已完成' })).getByText('寄出合約')).toBeInTheDocument()
    expect(screen.getByText('6 項未完成，其中 1 項逾期')).toBeInTheDocument()
    await user.click(toggle)
    expect(headings()).not.toContain('已完成')
  })

  it('搜尋比對任務標題與筆記名稱；沒有結果顯示說明', async () => {
    const { user } = renderV3(<TodosPage />)
    await user.type(screen.getByRole('searchbox', { name: '搜尋任務' }), '報價')
    expect(screen.getByText('回覆設計組的報價')).toBeInTheDocument()
    expect(screen.getByText('寄出新版報價')).toBeInTheDocument()
    expect(screen.queryByText('買咖啡豆')).not.toBeInTheDocument()

    await user.clear(screen.getByRole('searchbox', { name: '搜尋任務' }))
    await user.type(screen.getByRole('searchbox', { name: '搜尋任務' }), '不存在的關鍵字')
    expect(screen.getByText('找不到符合「不存在的關鍵字」的任務。')).toBeInTheDocument()
  })

  it('改日期：選「明天」寫回明天的日期；沒日期的任務也能排日期', async () => {
    const { user } = renderV3(<TodosPage />)
    await user.click(screen.getByRole('button', { name: '改「整理上週發票」的日期' }))
    await user.click(await screen.findByRole('button', { name: '明天' }))
    expect(actions.reschedule).toHaveBeenCalledOnce()
    expect(actions.reschedule.mock.calls[0][0]).toMatchObject({ title: '整理上週發票' })
    expect(actions.reschedule.mock.calls[0][1]).toBe('2026-12-03')

    const undated = screen.getByRole('button', { name: '改「買咖啡豆」的日期' })
    expect(undated).toHaveTextContent('排日期')
    await user.click(undated)
    await user.click(await screen.findByRole('button', { name: '下週一' }))
    expect(actions.reschedule.mock.calls[1][1]).toBe('2026-12-07')
  })

  it('改日期：在月曆上點一天寫回那一天，目前的日期標示為已選取', async () => {
    const { user } = renderV3(<TodosPage />)
    await user.click(screen.getByRole('button', { name: '改「整理上週發票」的日期' }))
    expect(await screen.findByRole('button', { name: '2026年12月1日 星期二，已選取' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '2026年12月15日 星期二' }))
    expect(actions.reschedule).toHaveBeenCalledOnce()
    expect(actions.reschedule.mock.calls[0][1]).toBe('2026-12-15')
    expect(screen.queryByRole('button', { name: '明天' })).not.toBeInTheDocument()
  })

  it('點任務列打開所在筆記並收起待辦事項頁', async () => {
    const { user } = renderV3(<TodosPage />)
    await user.click(screen.getByRole('button', { name: '開啟「寄出新版報價」所在的筆記' }))
    expect(actions.setActiveFilePath).toHaveBeenCalledWith('Projects/報價單改版.md')
    expect(useMainPageOverlay.getState().visible).toBe(false)
  })

  it('沒有任何未完成任務時顯示空狀態', () => {
    useVaultIndexStore.getState().replaceAll(new Map())
    renderV3(<TodosPage />)
    expect(screen.getByText('沒有未完成的任務。')).toBeInTheDocument()
    expect(screen.getByText('0 項未完成')).toBeInTheDocument()
  })
})
