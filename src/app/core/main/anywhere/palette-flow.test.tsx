// Fork（almanac 命令面板評審）：⌘K 面板的鍵盤流程。
// 內文搜尋進入後自動選第一筆（按一次 Enter 就打開）、內文找不到時有下一步、「交給夥伴」要按兩次 Enter、第一列按 ↑ 不繞到交給夥伴。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderV3, screen, waitFor, within } from '@/test/render-v3'
import { useAnywhereStore } from '@/lib/anywhere/store'
import useArticleStore from '@/stores/article'
import useVaultIndexStore from '@/stores/vault-index'
import useDailySettingsStore from '@/stores/daily-settings'
import { useSidebarStore } from '@/stores/sidebar'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), loading: vi.fn() } }))

vi.mock('@/db/canvases', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/db/canvases')>(),
  getCanvasProjectSummaries: vi.fn(async () => []),
}))

const partners = vi.hoisted(() => [{ id: 'mia', name: 'Mia', role: 'commander', enabled: true }])
const handOffToPartner = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('./palette-proposals', () => ({
  usePalettePartners: () => partners,
  handOffToPartner,
  openProposalCard: vi.fn(),
  PaletteProposalFeed: () => null,
}))

vi.mock('@/lib/knowledge-search', () => ({ searchKnowledge: vi.fn(async () => []) }))

// ⌘↵ 開新視窗：Tauri 視窗 API 的邊界
const openEditorWindow = vi.hoisted(() => vi.fn(async () => true))
vi.mock('@/lib/editor-windows', () => ({ canOpenInEditorWindow: () => true, openEditorWindow }))

vi.mock('@/stores/eink', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/stores/eink')>()
  actual.default.setState({ init: async () => {}, pins: [] })
  return actual
})

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/core/main',
  useSearchParams: () => new URLSearchParams(),
}))

const { AnywhereCommandPalette } = await import('./command-palette')

const setActiveFilePath = vi.fn(async () => {})

async function openPalette(text: string) {
  act(() => useAnywhereStore.setState({ paletteOpen: true, paletteMode: 'default' }))
  const view = renderV3(<AnywhereCommandPalette />)
  await view.user.type(await screen.findByRole('combobox'), text)
  return view
}

const selected = (name: string | RegExp) => screen.getByRole('option', { name }).getAttribute('aria-selected')

beforeEach(() => {
  vi.clearAllMocks()
  useVaultIndexStore.getState().reset('/vault')
  useArticleStore.setState({
    activeFilePath: '',
    allArticle: [{ path: '想法/飛輪筆記.md', article: '這篇談到飛輪效應怎麼累積。' }] as never,
    loadAllArticle: async () => {},
    setActiveFilePath: setActiveFilePath as never,
  })
  useSidebarStore.setState({ showCenterPanel: vi.fn(async () => {}) as never })
})

afterEach(() => {
  useAnywhereStore.setState({ paletteOpen: false, paletteMode: 'default' })
  useVaultIndexStore.getState().reset('')
})

describe('⌘K 內文搜尋', () => {
  it('從「在內文中搜尋」進入後自動選第一筆結果，再按一次 Enter 就打開筆記', async () => {
    const { user } = await openPalette('飛輪')
    await waitFor(() => expect(selected('在內文中搜尋「飛輪」')).toBe('true'))

    await user.keyboard('{Enter}')
    const hit = await screen.findByRole('option', { name: /飛輪筆記/ }, { timeout: 3000 })
    await waitFor(() => expect(hit.getAttribute('aria-selected')).toBe('true'))
    expect(screen.getByRole('status')).toHaveTextContent('內文符合（1）')

    await user.keyboard('{Enter}')
    await waitFor(() => expect(setActiveFilePath).toHaveBeenCalledWith('想法/飛輪筆記.md', true, { tabOpenMode: 'preview' }))
  })

  it('內文找不到時提供「回一般搜尋」與交給夥伴，不是死路', async () => {
    const { user } = await openPalette('不存在的詞')
    await waitFor(() => expect(selected('在內文中搜尋「不存在的詞」')).toBe('true'))
    await user.keyboard('{Enter}')

    const back = await screen.findByRole('option', { name: '回一般搜尋「不存在的詞」' }, { timeout: 3000 })
    expect(screen.getByRole('group', { name: '筆記內文裡找不到「不存在的詞」' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: '交給 Mia · 指揮官 產生提案：不存在的詞' })).toBeInTheDocument()
    await waitFor(() => expect(back.getAttribute('aria-selected')).toBe('true'))

    await user.keyboard('{Enter}')
    expect(useAnywhereStore.getState().paletteMode).toBe('default')
    expect(screen.getByRole('combobox')).toHaveValue('不存在的詞')
  })
})

describe('⌘K 交給夥伴', () => {
  it('第一列按 ↑ 不會繞到最後的交給夥伴', async () => {
    const { user } = await openPalette('週報')
    await waitFor(() => expect(selected('在內文中搜尋「週報」')).toBe('true'))
    await user.keyboard('{ArrowUp}')
    expect(selected('在內文中搜尋「週報」')).toBe('true')
    expect(selected('交給 Mia · 指揮官 產生提案：週報')).toBe('false')
  })

  it('要按兩次 Enter 才送出：第一次只顯示要送出的內容', async () => {
    const { user } = await openPalette('週報')
    await waitFor(() => expect(selected('在內文中搜尋「週報」')).toBe('true'))
    await user.keyboard('{ArrowDown}')
    await waitFor(() => expect(selected('交給 Mia · 指揮官 產生提案：週報')).toBe('true'))

    await user.keyboard('{Enter}')
    expect(handOffToPartner).not.toHaveBeenCalled()
    expect(await screen.findByRole('option', { name: '再按一次 Enter 交給 Mia · 指揮官 產生提案：週報' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('再按一次 Enter 交給 Mia · 指揮官')

    await user.keyboard('{Enter}')
    await waitFor(() => expect(handOffToPartner).toHaveBeenCalledWith('mia', '週報'))
  })

  it('改了查詢就要重新確認', async () => {
    const { user } = await openPalette('週報')
    await user.keyboard('{ArrowDown}')
    await waitFor(() => expect(selected('交給 Mia · 指揮官 產生提案：週報')).toBe('true'))
    await user.keyboard('{Enter}')
    await screen.findByRole('option', { name: '再按一次 Enter 交給 Mia · 指揮官 產生提案：週報' })

    await user.type(screen.getByRole('combobox'), '草稿')
    expect(await screen.findByRole('option', { name: '交給 Mia · 指揮官 產生提案：週報草稿' })).toBeInTheDocument()
    expect(handOffToPartner).not.toHaveBeenCalled()
  })
})

describe('⌘K 文案', () => {
  it('有查詢時內文搜尋只有「在內文中搜尋」一個入口；「>」只列指令時仍有「搜尋筆記內文」', async () => {
    const { user } = await openPalette('搜尋')
    expect(await screen.findByRole('option', { name: '在內文中搜尋「搜尋」' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /^搜尋筆記內文/ })).toBeNull()

    const input = screen.getByRole('combobox')
    await user.clear(input)
    await user.type(input, '>搜尋')
    expect(await screen.findByRole('option', { name: /^搜尋筆記內文/ })).toBeInTheDocument()
  })

  it('交給夥伴那一列只寫「交給 名稱」，完整說明留在無障礙名稱', async () => {
    await openPalette('週報')
    const row = await screen.findByRole('option', { name: '交給 Mia · 指揮官 產生提案：週報' })
    expect(row).toHaveTextContent(/^交給 Mia · 指揮官週報$/)
  })
})

describe('⌘K 空查詢與「>」模式', () => {
  it('空查詢先列最近筆記（日誌資料夾顯示「日誌」），再列前三個主頁；側欄開關要搜尋或用「>」才列', async () => {
    useDailySettingsStore.setState({ dailyFolder: '20 Journal/21 Daily' })
    useVaultIndexStore.getState().upsert([
      { path: '20 Journal/21 Daily/2026-12-07.md', mtime: 2, frontmatter: null, tasks: [], links: [], aliases: [], tags: [], headings: [], blockIds: [] },
      { path: '10 Projects/12 京都旅行/行程.md', mtime: 1, frontmatter: null, tasks: [], links: [], aliases: [], tags: [], headings: [], blockIds: [] },
    ])
    act(() => useAnywhereStore.setState({ paletteOpen: true, paletteMode: 'default' }))
    renderV3(<AnywhereCommandPalette />)
    const recent = await screen.findByRole('group', { name: '最近筆記' })
    // 第一個有名稱的分組（輸入框外框也是 group，但沒有名稱）
    expect(screen.getAllByRole('group', { name: /./ })[0]).toHaveAccessibleName('最近筆記')
    expect(within(recent).getAllByRole('option').map(option => option.textContent)).toEqual([
      expect.stringMatching(/^2026-12-07日誌/),
      expect.stringMatching(/^行程京都旅行/),
    ])
    const pages = screen.getByRole('group', { name: '前往' })
    expect(within(pages).getAllByRole('option')).toHaveLength(3)
    expect(screen.queryByRole('option', { name: /^切換左側欄/ })).toBeNull()
  })

  it('「>」照分類分組：前往、新增、AI 與夥伴、檢視、工具', async () => {
    await openPalette('>')
    for (const name of ['前往', '新增', 'AI 與夥伴', '檢視', '工具']) {
      expect(await screen.findByRole('group', { name })).toBeInTheDocument()
    }
    expect(screen.getByRole('group', { name: '檢視' })).toHaveTextContent('切換左側欄')
  })
})

describe('⌘K 操作提示', () => {
  it('底部提示依模式換內容；內文模式輸入框旁有「內文」標籤，空白時按 ⌫ 移除', async () => {
    const { user } = await openPalette('飛輪')
    expect(screen.getByText('只列指令')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '離開內文搜尋' })).toBeNull()

    await waitFor(() => expect(selected('在內文中搜尋「飛輪」')).toBe('true'))
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('button', { name: '離開內文搜尋' })).toHaveTextContent('內文')
    expect(screen.getByText('返回')).toBeInTheDocument()
    expect(screen.queryByText('只列指令')).toBeNull()
    expect(screen.getByRole('combobox')).toHaveAttribute('placeholder', '搜尋筆記內文…')

    await user.clear(screen.getByRole('combobox'))
    await user.keyboard('{Backspace}')
    expect(useAnywhereStore.getState().paletteMode).toBe('default')
    expect(screen.queryByRole('button', { name: '離開內文搜尋' })).toBeNull()
  })

  it('「內文」標籤可以點掉，回到一般搜尋並保留查詢', async () => {
    const { user } = await openPalette('飛輪')
    await waitFor(() => expect(selected('在內文中搜尋「飛輪」')).toBe('true'))
    await user.keyboard('{Enter}')
    await user.click(await screen.findByRole('button', { name: '離開內文搜尋' }))
    expect(useAnywhereStore.getState().paletteMode).toBe('default')
    expect(screen.getByRole('combobox')).toHaveValue('飛輪')
  })

  it('底部提示也給螢幕報讀：輸入框的說明就是目前的操作提示', async () => {
    await openPalette('飛輪')
    expect(screen.getByRole('combobox')).toHaveAccessibleDescription(/只列指令/)
  })

  it('「⌘↵ 新視窗」只在選中能開新視窗的列（筆記）時出現', async () => {
    useVaultIndexStore.getState().upsert([{
      path: '知識/原子習慣.md', mtime: 1, frontmatter: null, tasks: [], links: [], aliases: [], tags: [], headings: [], blockIds: [],
    }])
    const { user } = await openPalette('原子')
    await waitFor(() => expect(screen.getByRole('option', { name: /^原子習慣/ })).toHaveAttribute('aria-selected', 'true'))
    expect(screen.getByText('新視窗')).toBeInTheDocument()
    await user.keyboard('{ArrowDown}')
    await waitFor(() => expect(selected('在內文中搜尋「原子」')).toBe('true'))
    expect(screen.queryByText('新視窗')).toBeNull()
  })

  it('內文結果也能 ⌘↵ 在新視窗打開', async () => {
    const { user } = await openPalette('飛輪')
    await waitFor(() => expect(selected('在內文中搜尋「飛輪」')).toBe('true'))
    await user.keyboard('{Enter}')
    const hit = await screen.findByRole('option', { name: /飛輪筆記/ }, { timeout: 3000 })
    await waitFor(() => expect(hit).toHaveAttribute('aria-selected', 'true'))
    expect(screen.getByText('新視窗')).toBeInTheDocument()
    await user.keyboard('{Meta>}{Enter}{/Meta}')
    await waitFor(() => expect(openEditorWindow).toHaveBeenCalledWith(expect.objectContaining({ path: '想法/飛輪筆記.md' })))
  })
})

describe('⌘K 選取跟著最相符的列', () => {
  it('結果晚到時仍選最上面那列；自己移動過就不再跳回去', async () => {
    const { user } = await openPalette('原子')
    await waitFor(() => expect(selected('在內文中搜尋「原子」')).toBe('true'))
    // 筆記索引晚到：標題命中的筆記出現在最上面，選取跟著過去
    act(() => useVaultIndexStore.getState().upsert([{
      path: '知識/原子習慣.md', mtime: 1, frontmatter: null, tasks: [], links: [], aliases: [], tags: [], headings: [], blockIds: [],
    }]))
    const note = await screen.findByRole('option', { name: /^原子習慣/ })
    await waitFor(() => expect(note.getAttribute('aria-selected')).toBe('true'))

    await user.keyboard('{ArrowDown}')
    await waitFor(() => expect(selected('在內文中搜尋「原子」')).toBe('true'))
  })
})

describe('⌘K 一般模式找不到', () => {
  it('標題都不符合時明說「沒有標題符合」，下一步是內文搜尋與交給夥伴', async () => {
    await openPalette('不存在的詞')
    const group = await screen.findByRole('group', { name: '沒有標題符合「不存在的詞」' })
    expect(group).toHaveTextContent('在內文中搜尋「不存在的詞」')
    expect(group).toHaveTextContent('交給 Mia · 指揮官')
    expect(screen.getByRole('status')).toHaveTextContent('沒有標題符合「不存在的詞」')
  })

  it('亂打的英數字不提議交給夥伴', async () => {
    await openPalette('zzqqxx')
    expect(await screen.findByRole('group', { name: '沒有標題符合「zzqqxx」' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: '在內文中搜尋「zzqqxx」' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /^交給 Mia/ })).toBeNull()
  })

  it('有標題結果時沒有「沒有標題符合」', async () => {
    useVaultIndexStore.getState().upsert([{
      path: '知識/原子習慣.md', mtime: 1, frontmatter: null, tasks: [], links: [], aliases: [], tags: [], headings: [], blockIds: [],
    }])
    await openPalette('原子')
    expect(await screen.findByRole('option', { name: /^原子習慣/ })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: /^沒有標題符合/ })).toBeNull()
  })
})

describe('⌘K 句子型查詢', () => {
  it('標題都不符合又像一句話時，交給夥伴排第一列並預先選取，仍要按兩次 Enter', async () => {
    const { user } = await openPalette('幫我整理這週的閱讀')
    const group = await screen.findByRole('group', { name: '沒有標題符合「幫我整理這週的閱讀」' })
    expect(within(group).getAllByRole('option').map(option => option.getAttribute('aria-label')))
      .toEqual(['交給 Mia · 指揮官 產生提案：幫我整理這週的閱讀', '在內文中搜尋「幫我整理這週的閱讀」'])
    await waitFor(() => expect(selected('交給 Mia · 指揮官 產生提案：幫我整理這週的閱讀')).toBe('true'))

    await user.keyboard('{Enter}')
    expect(handOffToPartner).not.toHaveBeenCalled()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(handOffToPartner).toHaveBeenCalledWith('mia', '幫我整理這週的閱讀'))
  })

  it('單一個詞仍先選「在內文中搜尋」', async () => {
    await openPalette('不存在的詞')
    await waitFor(() => expect(selected('在內文中搜尋「不存在的詞」')).toBe('true'))
  })
})

describe('⌘K 交給夥伴的確認狀態', () => {
  it('第一次 Enter 後說明會發生什麼，底部提示改成「送出／取消」', async () => {
    const { user } = await openPalette('週報')
    await user.keyboard('{ArrowDown}')
    await waitFor(() => expect(selected('交給 Mia · 指揮官 產生提案：週報')).toBe('true'))
    // 交給夥伴不能開新視窗，不提示 ⌘↵
    expect(screen.queryByText('新視窗')).toBeNull()
    expect(screen.getByText('打開')).toBeInTheDocument()

    await user.keyboard('{Enter}')
    const row = await screen.findByRole('option', { name: '再按一次 Enter 交給 Mia · 指揮官 產生提案：週報' })
    expect(row).toHaveAccessibleDescription('會在工作台產生一張提案，你接受後才寫進筆記庫')
    expect(screen.getByText('送出')).toBeInTheDocument()
    expect(screen.getByText('取消')).toBeInTheDocument()
    expect(screen.queryByText('新視窗')).toBeNull()
    expect(screen.queryByText('打開')).toBeNull()
  })
})

describe('⌘K 次要修正', () => {
  it('交給夥伴的提示先說 Tab 會換成誰', async () => {
    partners.push({ id: 'leo', name: 'Leo', role: 'secretary', enabled: true })
    try {
      await openPalette('週報')
      const row = await screen.findByRole('option', { name: '交給 Mia · 指揮官 產生提案：週報' })
      expect(row).toHaveTextContent('Tab 換成 Leo · 秘書')
    } finally {
      partners.pop()
    }
  })

  it('有標題結果時交給夥伴那組的標題不重複「交給」', async () => {
    useVaultIndexStore.getState().upsert([{
      path: '知識/原子習慣.md', mtime: 1, frontmatter: null, tasks: [], links: [], aliases: [], tags: [], headings: [], blockIds: [],
    }])
    await openPalette('原子')
    expect(await screen.findByRole('group', { name: '夥伴' })).toHaveTextContent('交給 Mia · 指揮官')
  })

  it('查「新增」時 ⌘N 新增筆記排第一', async () => {
    await openPalette('新增')
    const group = await screen.findByRole('group', { name: '指令' })
    expect(within(group).getAllByRole('option')[0]).toHaveAccessibleName(/^新增筆記/)
  })
})
