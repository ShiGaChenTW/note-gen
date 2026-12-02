// Fork（almanac ALMNC-119.5）：主導覽「知識」頁。左欄領域樹（最多兩層）＋未歸屬，右側是選中領域的 MOC；
// 頁首「新領域」與未歸屬清單的「新增領域」都走既有的探索流程（lib/domain-page/explore.ts）。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { within } from '@testing-library/react'
import { renderV3, screen } from '@/test/render-v3'
import type { Domain } from '@/lib/v3-model/domain'
import type { IndexedNote } from '@/lib/vault-index/index-note'

const mocks = vi.hoisted(() => ({
  listDomains: vi.fn(async (): Promise<Domain[]> => []),
  revealInFileTree: vi.fn(async () => {}),
  setActiveFilePath: vi.fn(async () => {}),
  readNote: vi.fn<(path: string) => Promise<string | null>>(async () => null),
  toast: vi.fn(),
}))

// 測試邊界：資料庫、筆記檔 I/O 與開檔（Tauri）。
vi.mock('@/db/v3-domains', () => ({ listDomains: mocks.listDomains }))
vi.mock('@/lib/daily/note-io', () => ({ revealInFileTree: mocks.revealInFileTree, readNote: mocks.readNote }))
vi.mock('sonner', () => ({ toast: mocks.toast }))
vi.mock('@/stores/article', async () => {
  const { create } = await import('zustand')
  return { default: Object.assign(create(() => ({})), { getState: () => ({ setActiveFilePath: mocks.setActiveFilePath }) }) }
})

const useVaultIndexStore = (await import('@/stores/vault-index')).default
const useMocStore = (await import('@/stores/moc')).default
const { parseMoc } = await import('@/lib/moc/parse')
const { useDomainPage } = await import('@/lib/sidebar-v3/domain-page')
const { useMainPageOverlay } = await import('@/lib/sidebar-v3/main-page-overlay')
const { setExploreHandler } = await import('@/lib/domain-page/explore')
const { KnowledgePage } = await import('./knowledge-page')

const domain = (id: string, name: string, parentId?: string): Domain => ({ id, name, parentId, overview: '', createdAt: Date.UTC(2026, 10, 20), updatedAt: Date.UTC(2026, 10, 22) })
const indexed = (path: string, frontmatter: Record<string, unknown>): IndexedNote =>
  ({ path, mtime: 0, frontmatter, tasks: [], links: [], aliases: [], tags: [], headings: [], blockIds: [] })

const MOC = [
  '---', 'id: M-20261120-000000-DATA', 'kind: domain', 'level: 2', '---', '# 資料工程', '',
  '上層：[[工程]]', '',
  '## ① 這個領域在回答什麼', '資料怎麼可靠地流到分析端？', '',
  '## ③ 章節', '',
  '### 怎麼重跑', '<!-- C-20261120-000001-RERN -->', '- [[stream]] ── 串流也要能重跑', '- [[idempotent]] ── 重跑的前提', '',
].join('\n')

function seed() {
  mocks.listDomains.mockResolvedValue([
    domain('eng', '工程'),
    domain('data', '資料工程', 'eng'),
    domain('ie', '工業工程'),
  ])
  useVaultIndexStore.setState({
    status: 'ready',
    notes: new Map([
      ['knowledge/idempotent.md', indexed('knowledge/idempotent.md', { type: 'knowledge', title: '冪等寫入' })],
      ['knowledge/stream.md', indexed('knowledge/stream.md', { type: 'knowledge', title: '串流處理' })],
      ['knowledge/pomodoro.md', indexed('knowledge/pomodoro.md', { type: 'knowledge', title: '番茄鐘', summary: '25 分鐘一輪' })],
      ['records/standup.md', indexed('records/standup.md', { type: 'record', title: '站會' })],
    ]),
  })
  useMocStore.setState({ mocs: [parseMoc(MOC, '20 領域/資料工程.md')], overLimit: [], loaded: true })
}

async function renderPage() {
  const result = renderV3(<KnowledgePage />)
  await screen.findByRole('button', { name: /^資料工程/ })
  return result
}

const tree = () => screen.getByRole('navigation', { name: '領域清單' })

beforeEach(() => {
  vi.clearAllMocks()
  useDomainPage.setState({ domainId: null })
  useMainPageOverlay.setState({ visible: true, page: 'knowledge' })
  seed()
})

afterEach(() => {
  useVaultIndexStore.getState().reset('')
  useMocStore.setState({ mocs: [], overLimit: [], loaded: false })
  useMainPageOverlay.setState({ visible: false, page: null })
})

describe('知識頁：領域樹（ALMNC-119.5 AC #1）', () => {
  it('左欄列出所有領域（最多兩層，子領域緊接在上層之後）與「未歸屬」', async () => {
    await renderPage()
    expect(screen.getByRole('region', { name: '知識' })).toBeVisible()
    const names = within(tree()).getAllByRole('button').map(button => button.textContent ?? '')
    expect(names.map(name => name.replace(/\d+$/, ''))).toEqual(['工程', '資料工程', '工業工程', '未歸屬'])
  })

  it('還沒選領域時，右側提示從左邊選一個領域', async () => {
    await renderPage()
    expect(screen.getByText('從左邊選一個領域，打開它的 MOC。')).toBeVisible()
  })

  it('頁首「新領域」啟動探索（交給探索流程的處理函式）', async () => {
    const handler = vi.fn()
    const off = setExploreHandler(handler)
    try {
      const { user } = await renderPage()
      await user.click(screen.getByRole('button', { name: '新領域' }))
      expect(handler).toHaveBeenCalledWith({ origin: 'new-domain', topic: '' })
    } finally {
      off()
    }
  })
})

describe('知識頁：點領域打開 MOC（ALMNC-119.5 AC #2）', () => {
  it('點領域在右側打開它的 MOC，並標示目前選中的領域', async () => {
    const { user } = await renderPage()
    const row = within(tree()).getByRole('button', { name: /^資料工程/ })
    await user.click(row)
    const moc = await screen.findByRole('article', { name: /資料工程/ })
    expect(within(moc).getByText('資料怎麼可靠地流到分析端？')).toBeVisible()
    expect(within(moc).getByRole('heading', { name: /怎麼重跑/ })).toBeVisible()
    expect(row).toHaveAttribute('aria-current', 'true')
    expect(within(tree()).getByRole('button', { name: /^工程/ })).not.toHaveAttribute('aria-current')
  })

  it('MOC 上點知識筆記會打開那則筆記', async () => {
    const { user } = await renderPage()
    await user.click(within(tree()).getByRole('button', { name: /^資料工程/ }))
    const moc = await screen.findByRole('article', { name: /資料工程/ })
    await user.click(within(moc).getByRole('button', { name: '打開筆記「串流處理」' }))
    expect(mocks.revealInFileTree).toHaveBeenCalledWith('knowledge/stream.md')
    expect(mocks.setActiveFilePath).toHaveBeenCalledWith('knowledge/stream.md')
  })

  it('MOC 頁首的上層領域可以直接切過去', async () => {
    const { user } = await renderPage()
    await user.click(within(tree()).getByRole('button', { name: /^資料工程/ }))
    const moc = await screen.findByRole('article', { name: /資料工程/ })
    await user.click(within(moc).getByRole('button', { name: '工程' }))
    expect(await screen.findByRole('article', { name: '工程' })).toBeVisible()
    expect(within(tree()).getByRole('button', { name: /^工程/ })).toHaveAttribute('aria-current', 'true')
  })
})

describe('知識頁：未歸屬（ALMNC-119.5 AC #3）', () => {
  it('點「未歸屬」列出沒被任何領域收錄的知識筆記，可選取後按「新增領域」發起探索', async () => {
    const handler = vi.fn()
    const off = setExploreHandler(handler)
    try {
      const { user } = await renderPage()
      const item = within(tree()).getByRole('button', { name: /^未歸屬/ })
      await user.click(item)
      expect(item).toHaveAttribute('aria-current', 'true')
      const list = screen.getByRole('region', { name: '未歸屬' })
      expect(within(list).getByRole('button', { name: '打開筆記「番茄鐘」' })).toBeVisible()
      expect(within(list).queryByText('冪等寫入')).toBeNull()
      expect(within(list).queryByText('站會')).toBeNull()

      const create = within(list).getByRole('button', { name: '新增領域' })
      expect(create).toBeDisabled()
      await user.click(within(list).getByRole('checkbox', { name: '選取「番茄鐘」' }))
      await user.click(create)
      expect(handler).toHaveBeenCalledWith({ origin: 'unassigned', notePaths: ['knowledge/pomodoro.md'] })
    } finally {
      off()
    }
  })

  it('未歸屬項目旁顯示筆記數', async () => {
    await renderPage()
    expect(within(tree()).getByRole('button', { name: /^未歸屬/ })).toHaveTextContent('未歸屬1')
  })
})

