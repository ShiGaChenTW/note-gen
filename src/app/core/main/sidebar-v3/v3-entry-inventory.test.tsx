import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, within } from '@testing-library/react'
import { renderV3, screen } from '@/test/render-v3'
import { useOrganizeTools } from '@/lib/sidebar-v3/knowledge'
import useDecideStore from '@/stores/decide'
import useWorkbenchStore from '@/stores/workbench'
import { useAnywhereStore } from '@/lib/anywhere/store'
import useArticleStore from '@/stores/article'
import useMocStore from '@/stores/moc'
import useSettingStore from '@/stores/setting'
import { DEFAULT_ROSTER } from '@/lib/agents/settings'
import { indexNote } from '@/lib/vault-index/index-note'
import useVaultIndexStore from '@/stores/vault-index'
import useThreadsStore from '@/stores/threads'
import { parseMoc } from '@/lib/moc/parse'
import { V3_ENTRY_INVENTORY } from './v3-entry-inventory'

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

vi.mock('@/db/v3-domains', () => ({
  listDomains: vi.fn(async () => []),
}))

vi.mock('../editor/markdown/outline', () => ({
  Outline: () => null,
}))

// ALMNC-122.7：命令面板的「待審提案」讀工作台投影；測試裡用固定的提案卡（預設沒有）
const reviewMock = vi.hoisted(() => ({ cards: [] as import('@/lib/workbench/cards').WorkbenchCard[] }))

vi.mock('@/lib/workbench/use-workbench', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/workbench/use-workbench')>()
  return {
    ...actual,
    useWorkbenchCount: () => 0,
    useReviewData: () => ({ all: reviewMock.cards, visible: reviewMock.cards, aside: [], now: 0 }),
  }
})

vi.mock('@/db/canvases', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/db/canvases')>(),
  getCanvasProjects: vi.fn(async () => []),
}))

vi.mock('@/db/agents', () => ({
  ensureDefaultRoster: vi.fn(async () => []),
  listAgentSettings: vi.fn(async () => [...DEFAULT_ROSTER].reverse().map((agent, index) => ({
    ...agent, id: agent.role, createdAt: index, updatedAt: index,
  }))),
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
const { OrganizePanel } = await import('./organize-panel')
const { AnywhereCommandPalette } = await import('../anywhere/command-palette')
const { KnowledgePage } = await import('../knowledge/knowledge-page')

/**
 * Strip trailing shortcut badges (e.g. `⌘⇧A`, `⌘⇧H`) from an option's
 * accessible name so assertions match the localized command title cleanly.
 */
function stripShortcutSuffix(label: string): string {
  return label.replace(/\s*[⌘⇧⌥⌃][A-Z0-9⌘⇧⌥⌃+\[\]\\/,\s]*$/u, '').trim()
}

/** ALMNC-122.7：有查詢時最後一列「交給夥伴」不是固定指令，比對指令清單時另外檢查。 */
const HAND_OFF_PREFIX = `${V3_ENTRY_INVENTORY.commandPaletteHandOff[0]}：`
/** ALMNC-111.1：有查詢時「內文」分組的「在內文中搜尋「…」」也不是固定指令。 */
const FULLTEXT_PREFIX = `${V3_ENTRY_INVENTORY.commandPaletteFulltext[0]}「`
function paletteCommandLabels(): string[] {
  return getAccessibleLabels('option', undefined, stripShortcutSuffix)
    .filter(label => !label.startsWith(HAND_OFF_PREFIX) && !label.startsWith(FULLTEXT_PREFIX))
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
    useOrganizeTools.setState({ tab: 'timeline' })
    useAnywhereStore.setState({ paletteOpen: false })
    useArticleStore.setState({ activeFilePath: '' })
  })

  afterEach(() => {
    cleanup()
    useVaultIndexStore.getState().reset('')
    useThreadsStore.getState().hide()
    useSettingStore.setState({ workspacePath: '' })
    useSettingStore.setState({ almanacResearchMapV1: false })
    useMocStore.setState({ mocs: [], loaded: false })
    useOrganizeTools.setState({ tab: 'timeline' })
    useAnywhereStore.setState({ paletteOpen: false })
    useArticleStore.setState({ activeFilePath: '' })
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

  it('側欄版型（ALMNC-120.4）：導覽不加小標，舊入口都還在（搜尋在頂端、新增選單與最近刪除在最底一列）', () => {
    renderV3(<SidebarV3 />)
    expect(screen.queryByText('主要')).toBeNull()
    expect(screen.getAllByRole('button', { name: '搜尋或下指令' })).toHaveLength(1)
    for (const name of ['說明', '新增', '最近刪除', '設定', '標籤', '全部筆記']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
  })

  it('夥伴列先放對話，再依角色排序；點對話後標示目前頁面', async () => {
    const { user } = renderV3(<SidebarV3 />)
    const row = within(screen.getByRole('region', { name: '夥伴' })).getByRole('list')
    await within(row).findByRole('button', { name: 'Nora · 研究員' })
    expect(getAccessibleLabels('button', row)).toEqual([...V3_ENTRY_INVENTORY.companionRow])

    const chat = within(row).getByRole('button', { name: '對話' })
    await user.click(chat)
    expect(chat).toHaveAttribute('aria-current', 'page')
    expect(useThreadsStore.getState().visible).toBe(true)
    expect(within(screen.getByRole('navigation', { name: '主要導覽' })).queryByRole('button', { current: 'page' })).toBeNull()
  })

  it('待辦事項徽章只計未完成的索引任務，檔案樹標題沿用筆記庫名稱', () => {
    const note = indexNote('測試.md', '- [ ] 第一件\n- [x] 已完成\n- [ ] 第二件', 1)
    useVaultIndexStore.getState().replaceAll(new Map([[note.path, note]]))
    useSettingStore.setState({ workspacePath: '/Users/scottchen/我的專案筆記庫' })
    renderV3(<SidebarV3 />)

    const nav = screen.getByRole('navigation', { name: '主要導覽' })
    const todos = within(nav).getByRole('button', { name: '待辦事項 2 項未完成' })
    expect(within(todos).getByText('2')).toBeVisible()
    expect(screen.getByRole('region', { name: '我的專案筆記庫' })).toBeVisible()
  })

  it('從命令面板選擇前往整理後打開工作台的整理分頁（ALMNC-119.6）', async () => {
    useDecideStore.setState({ visible: false })
    useWorkbenchStore.setState({ tab: 'review' })
    useAnywhereStore.setState({ paletteOpen: true })
    const { user } = renderV3(<AnywhereCommandPalette />)

    await user.type(await screen.findByRole('combobox'), '整理')
    await user.click(await screen.findByRole('option', { name: '前往整理' }))
    expect(useDecideStore.getState().visible).toBe(true)
    expect(useWorkbenchStore.getState().tab).toBe('organize')
    act(() => useDecideStore.getState().hide())
  })

  it('整理分頁的工具與清單完全一致且保留畫布、沒有領域（ALMNC-119.6）', () => {
    renderV3(<OrganizePanel />)

    const tablist = within(screen.getByRole('region', { name: '整理' })).getByRole('tablist', { name: '整理頁面' })
    for (const label of V3_ENTRY_INVENTORY.organizeTabs) {
      expect(within(tablist).getByRole('tab', { name: label })).toBeInTheDocument()
    }
    expect(getAccessibleLabels('tab', tablist)).toEqual([
      ...V3_ENTRY_INVENTORY.organizeTabs,
    ])
    expect(within(tablist).getByRole('tab', { name: '畫布' })).toBeInTheDocument()
    expect(within(tablist).queryByRole('tab', { name: '領域' })).not.toBeInTheDocument()
  })

  it('知識頁的固定入口與清單完全一致（ALMNC-119.5）', async () => {
    useVaultIndexStore.setState({ status: 'ready' })
    useMocStore.setState({ mocs: [], loaded: true })
    renderV3(<KnowledgePage />)

    const page = screen.getByRole('region', { name: '知識' })
    await within(page).findByText(/還沒有領域/)
    for (const label of V3_ENTRY_INVENTORY.knowledgePage) {
      expect(within(page).getByRole('button', { name: new RegExp(`^${label}`) })).toBeInTheDocument()
    }
    expect(getAccessibleLabels('button', page, name => name.replace(/\s*\d+$/, ''))).toEqual([
      ...V3_ENTRY_INVENTORY.knowledgePage,
    ])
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

  // Fork（almanac 命令面板評審）：書背指令補中文關鍵字，打「書背」就列出全部五個（原本只有英文 pane、spine）
  it('命令面板打「書背」列出全部書背指令', async () => {
    useAnywhereStore.setState({ paletteOpen: true })
    const { user } = renderV3(<AnywhereCommandPalette />)
    await user.type(await screen.findByRole('combobox'), '書背')
    await screen.findAllByRole('option')
    expect(new Set(paletteCommandLabels())).toEqual(new Set(['拉回右側書背', '將作用中窗格推到右側', '新增窗格', '關閉作用中窗格', '切換滑動書背']))
  })

  it('命令面板預設顯示前 3 項且可搜尋全部項目，與清單完全一致', async () => {
    useAnywhereStore.setState({ paletteOpen: true })
    const { user } = renderV3(<AnywhereCommandPalette />)

    await screen.findAllByRole('option')
    const initialExpected = V3_ENTRY_INVENTORY.commandPalette.slice(0, 3)
    const initialActual = getAccessibleLabels('option', undefined, stripShortcutSuffix)

    expect(initialActual).toEqual([...initialExpected])

    const seen = new Set(initialActual)
    const searchInput = screen.getByRole('combobox')

    for (const query of ['切換', '開啟', '畫布', '拉回', '推到', '新增窗格', '作用中窗格', '滑動書背', '前往', '快捷鍵', '全部筆記', '新增筆記', '新增資料源', '掃描', '查看', '瀏覽器', '問 AI', '新對話']) {
      await user.clear(searchInput)
      await user.type(searchInput, query)

      const filteredExpected = V3_ENTRY_INVENTORY.commandPalette.filter((label) =>
        label.includes(query),
      )
      await screen.findAllByRole('option')
      // ALMNC-122.7：每個查詢的最後一列都是「交給夥伴」（預設指揮官）
      expect(await screen.findByRole('option', { name: `${HAND_OFF_PREFIX}${query}` })).toBeInTheDocument()
      // ALMNC-111.1：每個查詢都有「在內文中搜尋「查詢」」
      expect(screen.getByRole('option', { name: `${FULLTEXT_PREFIX}${query}」` })).toBeInTheDocument()
      const filteredActual = paletteCommandLabels()

      expect(filteredActual).toHaveLength(filteredExpected.length)
      expect(new Set(filteredActual)).toEqual(new Set(filteredExpected))

      for (const label of filteredActual) {
        seen.add(label)
      }
    }

    // 命令面板評審：有查詢時「在內文中搜尋」就是內文入口，「搜尋筆記內文」指令只在「>」模式列出
    await user.clear(searchInput)
    await user.type(searchInput, '>搜尋筆記內文')
    await screen.findAllByRole('option')
    for (const label of paletteCommandLabels()) seen.add(label)

    expect(seen.size).toBe(V3_ENTRY_INVENTORY.commandPalette.length)
    expect(seen).toEqual(new Set(V3_ENTRY_INVENTORY.commandPalette))
  })

  it('命令面板的「交給夥伴」可用 Tab／⇧Tab 換夥伴，「>」開頭只列指令（ALMNC-122.7）', async () => {
    useAnywhereStore.setState({ paletteOpen: true })
    const { user } = renderV3(<AnywhereCommandPalette />)
    const input = await screen.findByRole('combobox')
    await user.type(input, '京都行程')
    expect(await screen.findByRole('option', { name: '交給 Mia · 指揮官 產生提案：京都行程' })).toBeInTheDocument()
    await user.keyboard('{Tab}')
    expect(await screen.findByRole('option', { name: '交給 Leo · 秘書 產生提案：京都行程' })).toBeInTheDocument()
    expect(input).toHaveFocus()
    await user.keyboard('{Shift>}{Tab}{/Shift}{Shift>}{Tab}{/Shift}')
    expect(await screen.findByRole('option', { name: '交給 Nora · 研究員 產生提案：京都行程' })).toBeInTheDocument()

    await user.clear(input)
    await user.type(input, '>開啟')
    expect(screen.queryByRole('group', { name: '交給夥伴' })).not.toBeInTheDocument()
    expect(paletteCommandLabels().every(label => V3_ENTRY_INVENTORY.commandPalette.includes(label as never))).toBe(true)
    expect(paletteCommandLabels().length).toBeGreaterThan(0)
  })

  it('命令面板有查詢時列出待審提案，選中行內展開摘要，選了打開工作台那張提案（ALMNC-122.7）', async () => {
    const card = {
      key: 'collect:e2e:1', kind: 'proposal', group: 'proposal', label: 'note', verb: 'add',
      title: '京都楓葉筆記', summary: 'Mia 建議新增一篇知識筆記', by: 'Mia', at: 1, actions: [],
    } as const satisfies import('@/lib/workbench/cards').WorkbenchCard
    reviewMock.cards = [card]
    try {
      useAnywhereStore.setState({ paletteOpen: true })
      const { user } = renderV3(<AnywhereCommandPalette />)
      const input = await screen.findByRole('combobox')
      expect(screen.queryByRole('group', { name: '待審提案' })).not.toBeInTheDocument()
      await user.type(input, '楓葉')
      const group = await screen.findByRole('group', { name: '待審提案' })
      const option = within(group).getByRole('option', { name: /京都楓葉筆記/ })
      expect(option).toHaveAccessibleDescription('Mia 建議新增一篇知識筆記')
      await user.keyboard('{Enter}')
      expect(useDecideStore.getState().visible).toBe(true)
      expect(useWorkbenchStore.getState()).toMatchObject({ tab: 'review', cursor: card.key, expanded: card.key })
    } finally {
      reviewMock.cards = []
      useDecideStore.getState().hide()
      useWorkbenchStore.setState({ cursor: null, expanded: null })
    }
  })

  it('即時頁面指令預設隱藏，開啟實驗旗標後可從命令面板打開', async () => {
    useAnywhereStore.setState({ paletteOpen: true })
    const { user } = renderV3(<AnywhereCommandPalette />)
    await user.type(screen.getByRole('combobox'), '即時頁面')
    expect(screen.queryByRole('option', { name: '即時頁面（實驗）' })).not.toBeInTheDocument()

    const [name] = V3_ENTRY_INVENTORY.experimentalCommandPalette
    try {
      act(() => useSettingStore.setState({ almanacLivePagesV1: true }))
      expect(paletteCommandLabels()).toEqual([name])
      await user.click(screen.getByRole('option', { name }))
      expect(await screen.findByRole('dialog', { name })).toBeInTheDocument()
    } finally {
      act(() => useSettingStore.setState({ almanacLivePagesV1: false }))
    }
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
