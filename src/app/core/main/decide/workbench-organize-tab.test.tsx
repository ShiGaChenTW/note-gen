// Fork（almanac ALMNC-119.6）：「整理」從主導覽移到工作台，成為第三個分頁（審核｜資料源｜整理）。
// 整理分頁重用原整理頁的工具（筆記時間軸、畫布、標籤、提示詞、大綱、外掛視圖）；領域已搬到主導覽「知識」頁。
// ⌘K「前往整理」、舊路由 /core/organize、store 裡的舊頁面值都導到這個分頁。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, within } from '@testing-library/react'
import { renderV3, screen } from '@/test/render-v3'

vi.mock('@tauri-apps/plugin-store', () => ({
  Store: { load: async () => ({ get: async () => undefined, set: vi.fn(), save: vi.fn() }) },
}))
vi.mock('@/db/agents', () => ({ listAgentSettings: async () => [], ensureDefaultRoster: async () => false }))
vi.mock('@/db/v3-domains', () => ({ listDomains: async () => [] }))
vi.mock('@/lib/collect/ai', () => ({ askCollectModel: async () => null }))
vi.mock('@/lib/decide/actions', () => ({ refreshJournal: vi.fn(async () => {}), acceptDecision: vi.fn(), rejectDecision: vi.fn(), DraftNotApplied: class extends Error {} }))
vi.mock('@/lib/workbench/actions', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/workbench/actions')>(),
  refreshSources: vi.fn(async () => {}),
}))
vi.mock('../jobs/job-result', () => ({ JobReviewPreview: () => null }))
// 整理工具本身是葉子元件（各自有測試）；這裡只看分頁切換與內容出現在哪裡。
vi.mock('../timeline/timeline-sidebar', () => ({ TimelineSidebar: () => <p>時間軸內容</p> }))
vi.mock('../canvas/canvas-sidebar', () => ({ CanvasActions: () => <button type="button">新增畫布</button>, CanvasSidebar: () => <p>畫布清單</p> }))
vi.mock('../note-tags/note-tags-sidebar', () => ({ default: () => <p>標籤樹</p> }))
vi.mock('../editor/markdown/outline', () => ({ Outline: () => <p>大綱內容</p> }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/core/main',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/check', () => ({ checkIsTauri: () => true, isMobileDevice: () => false }))

const useDecideStore = (await import('@/stores/decide')).default
const useWorkbenchStore = (await import('@/stores/workbench')).default
const useSettingStore = (await import('@/stores/setting')).default
const { useAnywhereStore } = await import('@/lib/anywhere/store')
const { useOrganizeTools } = await import('@/lib/sidebar-v3/knowledge')
const { openV3Page } = await import('@/lib/sidebar-v3/open-page')
const { resolveStoredV3Page } = await import('@/lib/sidebar-v3/routes')
const { DecideScreen } = await import('./decide-screen')
const { AnywhereCommandPalette } = await import('../anywhere/command-palette')
const { V3_ENTRY_INVENTORY } = await import('../sidebar-v3/v3-entry-inventory')

const workbench = () => screen.getByRole('region', { name: '工作台' })
const workbenchTabs = () => within(workbench()).getByRole('tablist', { name: '工作台分頁' })
const organizeTools = () => within(workbench()).getByRole('tablist', { name: '整理頁面' })
const tabNames = (tablist: HTMLElement) => within(tablist).getAllByRole('tab').map(tab => tab.textContent?.replace(/\d+$/, ''))

beforeEach(() => {
  useDecideStore.setState({ visible: false })
  useWorkbenchStore.setState({ tab: 'review' })
  useOrganizeTools.setState({ tab: 'timeline' })
  useAnywhereStore.setState({ paletteOpen: false })
  useSettingStore.setState({ outlinePlacement: 'editor' })
})

afterEach(() => {
  cleanup()
  act(() => useDecideStore.getState().hide())
})

describe('工作台的整理分頁（ALMNC-119.6）', () => {
  it('AC#1：工作台分頁依序為審核、資料源、整理', () => {
    act(() => useDecideStore.getState().show())
    renderV3(<DecideScreen />)
    expect(tabNames(workbenchTabs())).toEqual(['審核', '資料源', '整理'])
    expect(tabNames(workbenchTabs())).toEqual([...V3_ENTRY_INVENTORY.workbenchTabs])
  })

  it('AC#2：切到整理分頁看得到筆記時間軸、畫布、標籤，沒有領域；各工具切得過去', async () => {
    act(() => useDecideStore.getState().show())
    const { user } = renderV3(<DecideScreen />)
    await user.click(within(workbenchTabs()).getByRole('tab', { name: '整理' }))

    expect(within(workbenchTabs()).getByRole('tab', { name: '整理' })).toHaveAttribute('aria-selected', 'true')
    expect(tabNames(organizeTools())).toEqual([...V3_ENTRY_INVENTORY.organizeTabs])
    expect(within(organizeTools()).queryByRole('tab', { name: '領域' })).not.toBeInTheDocument()
    const panel = within(workbench()).getByRole('region', { name: '整理' })
    expect(within(panel).getByText('時間軸內容')).toBeVisible()

    await user.click(within(organizeTools()).getByRole('tab', { name: '畫布' }))
    expect(within(panel).getByText('畫布清單')).toBeVisible()
    expect(within(panel).getByRole('button', { name: '新增畫布' })).toBeVisible()

    await user.click(within(organizeTools()).getByRole('tab', { name: '標籤' }))
    expect(within(panel).getByText('標籤樹')).toBeVisible()
    expect(within(panel).queryByText('畫布清單')).not.toBeInTheDocument()
  })

  it('AC#2：設定把大綱放在側欄時，整理分頁多一個大綱工具', async () => {
    useSettingStore.setState({ outlinePlacement: 'sidebar' })
    act(() => useOrganizeTools.getState().show())
    const { user } = renderV3(<DecideScreen />)
    expect(tabNames(organizeTools())).toEqual(['筆記時間軸', '畫布', '標籤', '大綱'])
    await user.click(within(organizeTools()).getByRole('tab', { name: '大綱' }))
    expect(within(workbench()).getByText('開啟 Markdown 筆記並切換至視覺化模式，即可查看大綱。')).toBeVisible()
  })

  it('AC#3：⌘K「前往整理」打開工作台的整理分頁', async () => {
    useAnywhereStore.setState({ paletteOpen: true })
    const { user } = renderV3(<><AnywhereCommandPalette /><DecideScreen /></>)
    await user.type(await screen.findByRole('combobox'), '整理')
    await user.click(await screen.findByRole('option', { name: '前往整理' }))

    expect(within(workbenchTabs()).getByRole('tab', { name: '整理' })).toHaveAttribute('aria-selected', 'true')
    expect(within(workbench()).getByRole('region', { name: '整理' })).toBeVisible()
  })

  it('AC#3：舊路由 /core/organize 與 store 裡的舊頁面值都導到工作台的整理分頁', () => {
    for (const stored of ['/core/organize', 'organize', '/core/main?page=organize']) {
      act(() => useDecideStore.getState().hide())
      useWorkbenchStore.setState({ tab: 'review' })
      act(() => openV3Page(resolveStoredV3Page(stored)!))
      expect(useDecideStore.getState().visible).toBe(true)
      expect(useWorkbenchStore.getState().tab).toBe('organize')
    }
  })

  it('整理分頁上，審核與資料源的單鍵（J／K、Z）不作用', async () => {
    act(() => useOrganizeTools.getState().show('canvases'))
    const { user } = renderV3(<DecideScreen />)
    const selectRow = vi.spyOn(useWorkbenchStore.getState(), 'selectRow')
    await user.keyboard('j')
    expect(selectRow).not.toHaveBeenCalled()
    expect(useWorkbenchStore.getState().tab).toBe('organize')
  })
})
