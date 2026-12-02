// Fork（almanac ALMNC-110.3）：領域頁整頁試點——旗標、預設與原生一致、重排／隱藏／加入、原生互動照常、
// 版面的復原上一版與回到預設、壞檔退回原生畫面。
import { lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderV3, screen, within } from '@/test/render-v3'
import type { DomainNode } from '@/lib/domain-page/model'
import type { MocPageView } from '@/lib/domain-page/moc-view'
import { encodeLivePage } from '@/lib/live-pages/program'
import { createUiSlotFiles } from '@/lib/ui-slots/files'
import useSettingStore from '@/stores/setting'
import { useUiSlotStore } from '@/stores/ui-slots'
import { DomainDetail } from '../sidebar-v3/domains-tab'

const env = vi.hoisted(() => ({ root: '', openFile: vi.fn(async () => {}), reveal: vi.fn(async () => {}), rendered: [] as string[] }))
vi.mock('@/lib/check', () => ({ checkIsTauri: () => true, isMobileDevice: () => false }))
vi.mock('@/lib/workspace', () => ({ getWorkspaceAbsolutePath: async () => env.root }))
vi.mock('@/stores/article', () => ({ default: { getState: () => ({ setActiveFilePath: env.openFile }) } }))
vi.mock('@/lib/daily/note-io', () => ({ revealInFileTree: env.reveal, readNote: async () => null }))
// 頁首的研究圖與探索按鈕跟版面無關（葉子元件）。
vi.mock('@/app/core/main/research-map/domain-actions', () => ({ DomainActions: () => null }))
vi.mock('@/app/core/main/moc/exploration-actions', () => ({ ExplorationActions: () => null }))
vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: async (path: string) => lstat(path).then(() => true, () => false),
  lstat: async (path: string) => {
    const stat = await lstat(path)
    return { isDirectory: stat.isDirectory(), isFile: stat.isFile(), isSymlink: stat.isSymbolicLink(), size: stat.size }
  },
  readTextFile: (path: string) => readFile(path, 'utf8'),
  rename: (from: string, to: string) => rename(from, to),
  mkdir: (path: string) => mkdir(path),
  readDir: async (path: string) => (await readdir(path, { withFileTypes: true })).map(entry => ({
    name: entry.name, isFile: entry.isFile(), isDirectory: entry.isDirectory(), isSymlink: entry.isSymbolicLink(),
  })),
  writeTextFile: (path: string, content: string, options?: { createNew?: boolean }) => writeFile(path, content, { flag: options?.createNew ? 'wx' : 'w' }),
  remove: (path: string) => unlink(path),
}))
// 記下整頁模式真的畫了哪份頁面（整頁與原生畫面看起來可以一模一樣，要確認走的是 OpenUI）；其餘照原本的 LivePagePreview。
vi.mock('@/lib/live-pages/preview', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/live-pages/preview')>()
  return {
    LivePagePreview: (props: Parameters<typeof actual.LivePagePreview>[0]) => {
      if (props.library) env.rendered.push(props.source)
      if (props.source.includes('Boom')) throw new Error('boom')
      return <actual.LivePagePreview {...props} />
    },
  }
})

const NOTE = '30 筆記/冪等寫入.md'
const PAGE_FILE = () => join(env.root, '.notegen/slots/domain-page.openui')
const DEFAULT = 'root = DomainPage([DomainLinks(), Position(), StartHere(), Chapters(), KeyConclusions(), OpenQuestions(), CustomBlock()])'
const NATIVE_HEADINGS = ['資料工程', '定位問題', '從這裡開始', '章節', '怎麼重跑', '重點結論', '待釐清', '未解']

const domain = (id: string, name: string, parentId?: string) => ({ id, name, parentId, overview: '', createdAt: Date.UTC(2026, 10, 20), updatedAt: Date.UTC(2026, 10, 22) })
const parentNode: DomainNode = { domain: domain('ENGR', '工程'), path: '工程', notes: [], children: [] }
const node: DomainNode = { domain: domain('DATA', '資料工程', 'ENGR'), path: '資料工程', notes: [], children: [] }
parentNode.children.push(node)
const view: MocPageView = {
  exploring: false,
  noteCount: 1,
  parent: { name: '工程', label: '工程', linked: true },
  related: [],
  adjacent: [{ name: '串流', label: '串流', linked: true }],
  position: '資料怎麼可靠地流到分析端？',
  start: ['先讀 [[冪等寫入]]'],
  chapters: [{ key: 'C1', id: 'C1', title: '怎麼重跑', unsorted: false, count: 1, notes: [{ target: '冪等寫入', title: '冪等寫入', path: NOTE, relation: '重跑的前提', reference: false }] }],
  conclusions: ['重跑一定要冪等（出處 [[冪等寫入]]）'],
  open: [{ kind: 'unresolved', items: [{ kind: 'unresolved', text: '串流要不要分區', source: '週會' }] }],
}

function renderDetail(onOpen = vi.fn()) {
  const result = renderV3(<DomainDetail node={node} tree={[parentNode]} view={view} notePaths={[NOTE]} onOpen={onOpen} onBack={vi.fn()} />)
  return { ...result, onOpen, article: screen.getByRole('article', { name: '資料工程' }) }
}

function headings(article: HTMLElement) {
  return within(article).getAllByRole('heading').map(heading => heading.textContent?.replace(/\d+$/, '').trim())
}

async function writePage(source: string) {
  await mkdir(join(env.root, '.notegen/slots'), { recursive: true })
  await writeFile(PAGE_FILE(), encodeLivePage(source))
}

/** 等整頁模式畫完這份頁面（第一次會先畫原生畫面當載入中的畫面）。 */
async function waitForPage(source: string) {
  await vi.waitFor(() => expect(env.rendered).toContain(source))
}

beforeEach(async () => {
  env.root = await mkdtemp(join(tmpdir(), 'domain-page-'))
  env.rendered = []
  vi.clearAllMocks()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  useSettingStore.setState({ almanacUiSlotsV1: false, almanacUiSlotsDomainPageV1: false, workspacePath: env.root })
})

afterEach(async () => {
  vi.restoreAllMocks()
  await rm(env.root, { recursive: true, force: true })
})

describe('領域頁整頁（ALMNC-110.3）', () => {
  it('子旗標預設關閉；任一旗標關閉都是原生畫面、不走 OpenUI', async () => {
    expect(useSettingStore.getInitialState().almanacUiSlotsDomainPageV1).toBe(false)
    await writePage('root = DomainPage([Chapters()])')
    useSettingStore.setState({ almanacUiSlotsV1: false, almanacUiSlotsDomainPageV1: true })
    const { article, unmount } = renderDetail()
    expect(headings(article)).toEqual(NATIVE_HEADINGS)
    unmount()
    useSettingStore.setState({ almanacUiSlotsV1: true, almanacUiSlotsDomainPageV1: false })
    const second = renderDetail()
    await within(second.article).findByText(/每個領域頁加上/)
    expect(headings(second.article)).toEqual([...NATIVE_HEADINGS, '自訂區塊'])
    expect(env.rendered).toEqual([])
  })

  it('打開後沒有頁面檔：畫預設頁面，文字與區塊順序跟原生畫面一模一樣', async () => {
    useSettingStore.setState({ almanacUiSlotsV1: true })
    const nativeView = renderDetail()
    await within(nativeView.article).findByText(/每個領域頁加上/)
    const nativeText = nativeView.article.textContent
    const nativeHeadings = headings(nativeView.article)
    nativeView.unmount()

    useSettingStore.setState({ almanacUiSlotsDomainPageV1: true })
    const { article } = renderDetail()
    await waitForPage(DEFAULT)
    await within(article).findByText(/每個領域頁加上/)
    expect(headings(article)).toEqual(nativeHeadings)
    expect(article.textContent).toBe(nativeText)
    expect(within(article).queryByRole('group', { name: '領域頁版面' })).not.toBeInTheDocument()
  })

  it('重排＋隱藏＋加入：照頁面檔排列；原生互動照常（出處筆記、章節筆記、上層領域）', async () => {
    const source = 'root = DomainPage([DomainLinks(), KeyConclusions(), Position(), Chapters(), Paragraph("先看結論再補待釐清")])'
    await writePage(source)
    useSettingStore.setState({ almanacUiSlotsV1: true, almanacUiSlotsDomainPageV1: true })
    const { article, user, onOpen } = renderDetail()
    await waitForPage(source)
    await within(article).findByText('先看結論再補待釐清')
    expect(headings(article)).toEqual(['資料工程', '重點結論', '定位問題', '章節', '怎麼重跑'])
    expect(within(article).queryByRole('heading', { name: '從這裡開始' })).not.toBeInTheDocument()
    expect(within(article).queryByRole('heading', { name: '待釐清' })).not.toBeInTheDocument()

    await user.click(within(article).getByRole('button', { name: '冪等寫入' }))
    await vi.waitFor(() => expect(env.openFile).toHaveBeenCalledWith(NOTE))
    expect(env.reveal).toHaveBeenCalledWith(NOTE)
    await user.click(within(article).getByRole('button', { name: '打開筆記「冪等寫入」' }))
    expect(env.openFile).toHaveBeenCalledTimes(2)
    await user.click(within(article).getByRole('button', { name: '工程' }))
    expect(onOpen).toHaveBeenCalledWith('ENGR')
  })

  it('相關領域不是第一塊時放進頁面裡，有自己的小標', async () => {
    const source = 'root = DomainPage([Position(), DomainLinks()])'
    await writePage(source)
    useSettingStore.setState({ almanacUiSlotsV1: true, almanacUiSlotsDomainPageV1: true })
    const { article, user, onOpen } = renderDetail()
    await waitForPage(source)
    await vi.waitFor(() => expect(headings(article)).toEqual(['資料工程', '定位問題', '相關領域']))
    await user.click(within(article).getByRole('button', { name: '工程' }))
    expect(onOpen).toHaveBeenCalledWith('ENGR')
  })

  it('夥伴套用過：頁首有「領域頁版面」的復原上一版與回到預設', async () => {
    useSettingStore.setState({ almanacUiSlotsV1: true, almanacUiSlotsDomainPageV1: true })
    const { article, user } = renderDetail()
    await waitForPage(DEFAULT)
    const files = createUiSlotFiles(env.root)
    await files.write('domain-page', 'root = DomainPage([DomainLinks(), Chapters()])')
    await files.write('domain-page', 'root = DomainPage([DomainLinks(), KeyConclusions()])')
    act(() => useUiSlotStore.getState().bump('domain-page'))
    await vi.waitFor(() => expect(headings(article)).toEqual(['資料工程', '重點結論']))
    const controls = within(article).getByRole('group', { name: '領域頁版面' })
    expect(controls).toHaveTextContent('版面已自訂')

    await user.click(within(controls).getByRole('button', { name: '復原上一版' }))
    await vi.waitFor(() => expect(headings(article)).toEqual(['資料工程', '章節', '怎麼重跑']))
    await user.click(within(article).getByRole('button', { name: '回到預設' }))
    await expect.poll(() => lstat(PAGE_FILE()).then(() => true, () => false)).toBe(false)
    // 回到預設也留了版本，可以再復原（這時已經沒有自訂內容，不再有「回到預設」）
    const after = await within(article).findByRole('group', { name: '領域頁版面' })
    expect(within(after).getByRole('button', { name: '復原上一版' })).toBeEnabled()
    expect(within(after).queryByRole('button', { name: '回到預設' })).not.toBeInTheDocument()
    expect(after).not.toHaveTextContent('版面已自訂')
    await vi.waitFor(() => expect(headings(article)).toEqual([...NATIVE_HEADINGS, '自訂區塊']))
  })

  it.each([
    ['檔案格式讀不懂', 'root = DomainPage(['],
    ['沒過檢查（重複的原生區塊）', encodeLivePage('root = DomainPage([Chapters(), Chapters()])')],
    ['畫的時候丟錯', encodeLivePage('root = DomainPage([Paragraph("Boom")])')],
  ])('%s：退回原生畫面，頁首顯示錯誤與「回到預設」', async (_case, content) => {
    await mkdir(join(env.root, '.notegen/slots'), { recursive: true })
    await writeFile(PAGE_FILE(), content)
    useSettingStore.setState({ almanacUiSlotsV1: true, almanacUiSlotsDomainPageV1: true })
    const { article, user } = renderDetail()
    const alert = await within(article).findByRole('alert')
    expect(alert).toHaveTextContent('領域頁版面無法顯示')
    expect(alert).toHaveTextContent('先顯示原本的版面')
    expect(headings(article)).toEqual([...NATIVE_HEADINGS, '自訂區塊'])
    await user.click(within(alert).getByRole('button', { name: '回到預設' }))
    await vi.waitFor(() => expect(within(article).queryByRole('alert')).not.toBeInTheDocument())
    expect(await readFile(`${PAGE_FILE()}.bak`, 'utf8')).toBe(content)
    expect(headings(article)).toEqual([...NATIVE_HEADINGS, '自訂區塊'])
  })
})
