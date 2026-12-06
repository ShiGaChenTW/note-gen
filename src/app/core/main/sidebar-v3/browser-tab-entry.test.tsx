// Fork（almanac ALMNC-111.6）：V3 開第一個瀏覽器分頁的入口。側欄「＋」選單與指令面板都送出
// 「editor-new-browser-tab」請求（editor-layout 接手，在作用中群組呼叫 handleNewBrowser），並收起全頁畫面。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderV3, screen, waitFor } from '@/test/render-v3'
import emitter from '@/lib/emitter'
import { useAnywhereStore } from '@/lib/anywhere/store'
import useArticleStore from '@/stores/article'
import { requestNewBrowserTab } from '../editor/browser-tab-request'

const toast = vi.hoisted(() => ({ loading: vi.fn(), success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

vi.mock('../file', () => ({
  FileSidebar: () => null,
}))

vi.mock('../file/file-actions', () => ({
  FileActions: () => null,
}))

vi.mock('@/db/canvases', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/db/canvases')>(),
  getCanvasProjectSummaries: vi.fn(async () => []),
}))

// 待審提案固定為空（同一個陣列，免得面板每次 render 都拿到新的提案清單）
const noCards = vi.hoisted(() => [] as never[])
vi.mock('@/lib/workbench/use-workbench', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/workbench/use-workbench')>()
  return { ...actual, useWorkbenchCount: () => 0, useReviewData: () => ({ all: noCards, visible: noCards, aside: noCards, now: 0 }) }
})

vi.mock('@/db/agents', () => ({
  ensureDefaultRoster: vi.fn(async () => []),
  listAgentSettings: vi.fn(async () => []),
}))

vi.mock('@/stores/eink', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/stores/eink')>()
  actual.default.setState({ init: async () => {}, pins: [] })
  return actual
})

const push = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/core/main',
  useSearchParams: () => new URLSearchParams(),
}))

const { SidebarV3 } = await import('./sidebar-v3')
const { AnywhereCommandPalette } = await import('../anywhere/command-palette')

const events: string[] = []
const onNewBrowserTab = vi.fn(() => { events.push('new-browser-tab') })
const onShowEditor = vi.fn(() => { events.push('show-editor') })

beforeEach(() => {
  vi.clearAllMocks()
  events.length = 0
  useAnywhereStore.setState({ paletteOpen: false })
  useArticleStore.setState({ activeFilePath: '' })
  emitter.on('editor-new-browser-tab', onNewBrowserTab)
  emitter.on('show-editor', onShowEditor)
})

afterEach(() => {
  emitter.off('editor-new-browser-tab', onNewBrowserTab)
  emitter.off('show-editor', onShowEditor)
  useAnywhereStore.setState({ paletteOpen: false })
})

describe('requestNewBrowserTab', () => {
  it('先收起全頁畫面再請編輯區開瀏覽器分頁', () => {
    expect(requestNewBrowserTab()).toBe(true)
    expect(events).toEqual(['show-editor', 'new-browser-tab'])
  })

  it('編輯區還沒掛上（沒有人接）時回傳 false，不送出任何事件', () => {
    emitter.off('editor-new-browser-tab', onNewBrowserTab)
    expect(requestNewBrowserTab()).toBe(false)
    expect(events).toEqual([])
  })
})

describe('側欄＋選單：新增瀏覽器分頁', () => {
  it('選「新增瀏覽器分頁」送出開瀏覽器分頁的請求', async () => {
    const { user } = renderV3(<SidebarV3 />)

    await user.click(screen.getByRole('button', { name: '新增' }))
    await user.click(await screen.findByRole('menuitem', { name: '新增瀏覽器分頁' }))

    expect(onNewBrowserTab).toHaveBeenCalledOnce()
    expect(onShowEditor).toHaveBeenCalledOnce()
  })
})

describe('命令面板：新增瀏覽器分頁', () => {
  async function runCommand() {
    act(() => useAnywhereStore.setState({ paletteOpen: true }))
    const { user } = renderV3(<AnywhereCommandPalette />)
    await user.type(await screen.findByRole('combobox'), '瀏覽器')
    await user.click(await screen.findByRole('option', { name: '新增瀏覽器分頁' }))
  }

  it('回到編輯區並送出開瀏覽器分頁的請求', async () => {
    await runCommand()

    await waitFor(() => expect(onNewBrowserTab).toHaveBeenCalledOnce())
    expect(push).toHaveBeenCalledWith('/core/main')
    expect(useAnywhereStore.getState().paletteOpen).toBe(false)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('編輯區沒有接手時提示錯誤', async () => {
    emitter.off('editor-new-browser-tab', onNewBrowserTab)

    await runCommand()

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('無法開啟瀏覽器分頁，請再試一次'))
    expect(onShowEditor).not.toHaveBeenCalled()
  })
})
