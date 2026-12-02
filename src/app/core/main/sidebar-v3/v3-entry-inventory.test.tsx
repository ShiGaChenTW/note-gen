import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, screen, within } from '@testing-library/react'
import { renderV3 } from '@/test/render-v3'
import { useKnowledgeOverlay } from '@/lib/sidebar-v3/knowledge'
import { useAnywhereStore } from '@/lib/anywhere/store'
import useArticleStore from '@/stores/article'
import useMocStore from '@/stores/moc'
import useSettingStore from '@/stores/setting'
import { parseMoc } from '@/lib/moc/parse'
import { V3_ENTRY_INVENTORY } from './v3-entry-inventory'
import { listAgentSettings } from '@/db/agents'
import { useSettingsDialogStore } from '@/stores/settings-dialog'
import { useSidebarStyleStore } from '@/stores/sidebar-style'
import useDecideStore from '@/stores/decide'

vi.mock('../file', () => ({
  FileSidebar: () => null,
}))

vi.mock('../file/file-actions', () => ({
  FileActions: () => null,
}))

vi.mock('../timeline/timeline-sidebar', () => ({
  TimelineSidebar: () => null,
}))

vi.mock('../canvas/canvas-sidebar', () => ({
  CanvasActions: () => null,
  CanvasSidebar: () => null,
}))

vi.mock('../note-tags/note-tags-sidebar', () => ({
  default: () => null,
}))

vi.mock('./domains-tab', () => ({
  DomainsTab: () => null,
}))

vi.mock('../editor/markdown/outline', () => ({
  Outline: () => null,
}))

vi.mock('@/lib/workbench/use-workbench', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/workbench/use-workbench')>()
  return {
    ...actual,
    useWorkbenchCount: () => 0,
  }
})

vi.mock('@/db/canvases', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/db/canvases')>(),
  getCanvasProjects: vi.fn(async () => []),
}))

vi.mock('@/db/agents', () => ({
  ensureDefaultRoster: vi.fn(async () => []),
  listAgentSettings: vi.fn(async () => []),
}))

vi.mock('@/hooks/use-workspace-display-name', () => ({
  useWorkspaceDisplayName: () => (_path: string, defaultName: string) => defaultName,
}))

vi.mock('@/stores/eink', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/stores/eink')>()
  actual.default.setState({ init: async () => {}, pins: [] })
  return actual
})

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => '/core/main',
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock('@/lib/check', () => ({ checkIsTauri: () => true, isMobileDevice: () => false }))

const { DomainActions } = await import('../research-map/domain-actions')
const { SidebarV3 } = await import('./sidebar-v3')
const { KnowledgeScreen } = await import('./knowledge-screen')
const { AnywhereCommandPalette } = await import('../anywhere/command-palette')

/**
 * Strip trailing shortcut badges (e.g. `⌘⇧A`, `⌘⇧H`) from an option's
 * accessible name so assertions match the localized command title cleanly.
 */
function stripShortcutSuffix(label: string): string {
  return label.replace(/\s*[⌘⇧⌥⌃][A-Z0-9⌘⇧⌥⌃+\s]*$/u, '').trim()
}

/**
 * Collect ordered accessible labels for rendered ARIA role nodes via Testing
 * Library's accessible name calculation.
 */
function getAccessibleLabels(
  role: string,
  container?: HTMLElement,
  normalize: (name: string) => string = (name) => name.trim(),
): string[] {
  const queries = container ? within(container) : screen
  const byElement = new Map<Element, string>()
  const elements = queries.getAllByRole(role, {
    name: (accessibleName, element) => {
      byElement.set(element, normalize(accessibleName))
      return true
    },
  })
  return elements.map((element) => byElement.get(element) ?? '')
}

describe('V3 entry inventory', () => {
  beforeEach(() => {
    useKnowledgeOverlay.setState({ visible: false, tab: 'timeline' })
    useAnywhereStore.setState({ paletteOpen: false })
    useArticleStore.setState({ activeFilePath: '' })
  })

  afterEach(() => {
    cleanup()
    vi.mocked(listAgentSettings).mockClear()
    useSettingsDialogStore.getState().closeSettings()
    useSettingStore.setState({ almanacResearchMapV1: false })
    useMocStore.setState({ mocs: [], loaded: false })
    useKnowledgeOverlay.setState({ visible: false, tab: 'timeline' })
    useAnywhereStore.setState({ paletteOpen: false })
    useArticleStore.setState({ activeFilePath: '' })
  })

  it('精簡單欄可用鍵盤開啟搜尋，頁尾圖示可開啟最近刪除', async () => {
    const { user } = renderV3(<SidebarV3 />)
    const search = screen.getByRole('button', { name: '搜尋或下指令' })
    expect(search).toHaveAttribute('aria-keyshortcuts', 'Meta+K')
    search.focus()
    await user.keyboard('{Enter}')
    expect(useAnywhereStore.getState().paletteOpen).toBe(true)

    const trash = screen.getByRole('button', { name: '最近刪除' })
    expect(trash).toHaveAttribute('title', '最近刪除')
    await user.click(trash)
    expect(useSettingsDialogStore.getState().activeSection).toBe('trash')
  })

  it('六位夥伴可從字塊與更多選單操作，並顯示完整名稱與角色', async () => {
    vi.mocked(listAgentSettings).mockResolvedValueOnce(Array.from({ length: 6 }, (_, index) => ({
      id: String(index), name: `夥伴 ${index + 1}`, role: 'secretary', enabled: true,
    })) as Awaited<ReturnType<typeof listAgentSettings>>)
    const { user } = renderV3(<SidebarV3 />)

    expect(await screen.findByRole('button', { name: '夥伴 1 · 秘書' })).toHaveAttribute('title', '夥伴 1 · 秘書')
    expect(screen.getByRole('button', { name: '新增夥伴' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: /更多夥伴/ }))
    const last = await screen.findByRole('menuitem', { name: '夥伴 6 · 秘書' })
    last.focus()
    await user.keyboard('{Enter}')
    expect(useSettingsDialogStore.getState()).toMatchObject({ open: true, activeSection: 'general' })
  })

  it('主導覽按鈕與清單完全一致', () => {
    renderV3(<SidebarV3 />)

    const nav = screen.getByRole('navigation', { name: '主要導覽' })
    for (const label of V3_ENTRY_INVENTORY.mainNav) {
      expect(within(nav).getByRole('button', { name: label })).toBeInTheDocument()
    }
    expect(getAccessibleLabels('button', nav)).toEqual([
      ...V3_ENTRY_INVENTORY.mainNav,
    ])
  })

  it('整理頁面分頁與清單完全一致且保留畫布分頁', () => {
    useKnowledgeOverlay.setState({ visible: true, tab: 'timeline' })
    renderV3(<KnowledgeScreen />)

    const tablist = screen.getByRole('tablist', { name: '整理頁面' })
    for (const label of V3_ENTRY_INVENTORY.knowledgeTabs) {
      expect(within(tablist).getByRole('tab', { name: label })).toBeInTheDocument()
    }
    expect(getAccessibleLabels('tab', tablist)).toEqual([
      ...V3_ENTRY_INVENTORY.knowledgeTabs,
    ])
    expect(within(tablist).getByRole('tab', { name: '畫布' })).toBeInTheDocument()
  })

  it('開啟＋選單後項目與清單完全一致', async () => {
    const { user } = renderV3(<SidebarV3 />)

    await user.click(screen.getByRole('button', { name: '新增' }))
    await screen.findAllByRole('menuitem')

    for (const label of V3_ENTRY_INVENTORY.quickMenu) {
      expect(screen.getByRole('menuitem', { name: label })).toBeInTheDocument()
    }
    expect(getAccessibleLabels('menuitem')).toEqual([
      ...V3_ENTRY_INVENTORY.quickMenu,
    ])
  })

  it('命令面板預設顯示前 7 項且可搜尋全部項目，與清單完全一致', async () => {
    useAnywhereStore.setState({ paletteOpen: true })
    const { user } = renderV3(<AnywhereCommandPalette />)

    await screen.findAllByRole('option')
    const initialExpected = V3_ENTRY_INVENTORY.commandPalette.slice(0, 7)
    const initialActual = getAccessibleLabels('option', undefined, stripShortcutSuffix)

    expect(initialActual).toEqual([...initialExpected])

    const seen = new Set(initialActual)
    const searchInput = screen.getByRole('combobox')

    for (const query of ['切換', '開啟', '畫布']) {
      await user.clear(searchInput)
      await user.type(searchInput, query)

      const filteredExpected = V3_ENTRY_INVENTORY.commandPalette.filter((label) =>
        label.includes(query),
      )
      await screen.findAllByRole('option')
      const filteredActual = getAccessibleLabels('option', undefined, stripShortcutSuffix)

      expect(filteredActual).toHaveLength(filteredExpected.length)
      expect(new Set(filteredActual)).toEqual(new Set(filteredExpected))

      for (const label of filteredActual) {
        seen.add(label)
      }
    }

    expect(seen.size).toBe(V3_ENTRY_INVENTORY.commandPalette.length)
    expect(seen).toEqual(new Set(V3_ENTRY_INVENTORY.commandPalette))
  })

  it('領域頁的操作按鈕與清單完全一致（ALMNC-96.3）', () => {
    useSettingStore.setState({ almanacResearchMapV1: true })
    useMocStore.setState({ mocs: [parseMoc('---\nid: M-20261127-100000-AAAA\nkind: domain\n---\n', '20 領域/測試.md')], loaded: true })
    renderV3(<DomainActions domainId="M-20261127-100000-AAAA" mocId="M-20261127-100000-AAAA" />)

    const group = screen.getByRole('group', { name: '領域操作' })
    for (const label of V3_ENTRY_INVENTORY.domainActions) {
      expect(within(group).getByRole('button', { name: label })).toBeInTheDocument()
    }
    expect(getAccessibleLabels('button', group)).toEqual([...V3_ENTRY_INVENTORY.domainActions])
  })

  it('新增畫布同時出現在＋選單與命令面板（ALMNC-93）', async () => {
    const { user } = renderV3(
      <>
        <SidebarV3 />
        <AnywhereCommandPalette />
      </>,
    )

    await user.click(screen.getByRole('button', { name: '新增' }))
    expect(
      await screen.findByRole('menuitem', { name: '新增畫布' }),
    ).toBeInTheDocument()
    await user.keyboard('{Escape}')

    act(() => useAnywhereStore.setState({ paletteOpen: true }))
    await user.type(await screen.findByRole('combobox'), '新增畫布')
    expect(
      await screen.findByRole('option', {
        name: (accessibleName) => stripShortcutSuffix(accessibleName) === '新增畫布',
      }),
    ).toBeInTheDocument()
  })
})

describe('圖示列＋面板（ALMNC-104.3）', () => {
  beforeEach(() => {
    useSidebarStyleStore.setState({ style: 'rail' })
    useKnowledgeOverlay.setState({ visible: false, tab: 'timeline' })
    useAnywhereStore.setState({ paletteOpen: false })
  })

  afterEach(() => {
    cleanup()
    vi.mocked(listAgentSettings).mockClear()
    useSettingsDialogStore.getState().closeSettings()
    useSidebarStyleStore.setState({ style: 'compact' })
    useKnowledgeOverlay.setState({ visible: false, tab: 'timeline' })
    useDecideStore.setState({ visible: false })
  })

  it('圖示列導覽與清單完全一致，每顆都有名稱提示', () => {
    renderV3(<SidebarV3 />)
    const nav = screen.getByRole('navigation', { name: '主要導覽' })
    expect(getAccessibleLabels('button', nav)).toEqual([...V3_ENTRY_INVENTORY.mainNav])
    for (const label of V3_ENTRY_INVENTORY.mainNav) {
      expect(within(nav).getByRole('button', { name: label })).toHaveAttribute('title', label)
    }
  })

  it('可用鍵盤操作圖示列導覽', async () => {
    const { user } = renderV3(<SidebarV3 />)
    const knowledge = within(screen.getByRole('navigation', { name: '主要導覽' })).getByRole('button', { name: '整理' })
    knowledge.focus()
    await user.keyboard('{Enter}')
    expect(useKnowledgeOverlay.getState().visible).toBe(true)
  })

  it('面板頁首有筆記庫名稱、搜尋、新增與收合，下方有全部筆記', async () => {
    const { user } = renderV3(<SidebarV3 />)
    expect(screen.getByRole('heading', { name: '我的筆記' })).toBeVisible()
    expect(screen.getByRole('button', { name: '隱藏左側邊欄' })).toBeVisible()
    expect(screen.getByRole('button', { name: '全部筆記' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: '搜尋或下指令' }))
    expect(useAnywhereStore.getState().paletteOpen).toBe(true)

    await user.click(screen.getByRole('button', { name: '新增' }))
    await screen.findAllByRole('menuitem')
    expect(getAccessibleLabels('menuitem')).toEqual([...V3_ENTRY_INVENTORY.quickMenu])
  })

  it('圖示列有最近刪除與設定，都有名稱提示', async () => {
    const { user } = renderV3(<SidebarV3 />)
    const trash = screen.getByRole('button', { name: '最近刪除' })
    expect(trash).toHaveAttribute('title', '最近刪除')
    const settings = screen.getByRole('button', { name: '設定' })
    expect(settings).toHaveAttribute('title', '設定')
    await user.click(trash)
    expect(useSettingsDialogStore.getState()).toMatchObject({ open: true, activeSection: 'trash' })
  })

  it('六位夥伴放不下時，可從更多選單看到並操作每一位', async () => {
    vi.mocked(listAgentSettings).mockResolvedValueOnce(Array.from({ length: 6 }, (_, index) => ({
      id: String(index), name: `夥伴 ${index + 1}`, role: 'secretary', enabled: true,
    })) as Awaited<ReturnType<typeof listAgentSettings>>)
    const { user } = renderV3(<SidebarV3 />)

    expect(await screen.findByRole('button', { name: '夥伴 1 · 秘書' })).toHaveAttribute('title', '夥伴 1 · 秘書')
    await user.click(screen.getByRole('button', { name: '更多夥伴' }))
    for (const index of [4, 5, 6]) {
      expect(await screen.findByRole('menuitem', { name: `夥伴 ${index} · 秘書` })).toBeInTheDocument()
    }
    await user.click(screen.getByRole('menuitem', { name: '夥伴 6 · 秘書' }))
    expect(useSettingsDialogStore.getState()).toMatchObject({ open: true, activeSection: 'general' })
  })
})
