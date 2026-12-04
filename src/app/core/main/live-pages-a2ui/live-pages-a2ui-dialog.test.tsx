import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, within } from '@testing-library/react'
import { renderV3, screen } from '@/test/render-v3'
import { EXAMPLE_PAGE_FILE, parsePageFile } from '@/lib/live-pages-a2ui/page-file'
import type { LivePageDataSource } from '@/lib/live-pages-a2ui/page-file'

const vault = vi.hoisted(() => ({
  files: new Map<string, string>(),
  notes: 7,
  tasks: ['寄信'],
  queries: [] as string[],
}))
const generate = vi.hoisted(() => ({ impl: null as null | ((...args: unknown[]) => Promise<unknown>) }))

vi.mock('@/lib/workspace', () => ({ getWorkspaceAbsolutePath: async () => '/vault' }))
vi.mock('@/lib/live-pages-a2ui/generate', () => ({
  generateLivePage: (...args: unknown[]) => generate.impl ? generate.impl(...args) : Promise.resolve(null),
}))
vi.mock('@/lib/live-pages-a2ui/vault', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/live-pages-a2ui/vault')>()
  const { parsePageFile: parse } = await import('@/lib/live-pages-a2ui/page-file')
  return {
    ...actual,
    createLivePageVault: () => ({
      query: async (source: LivePageDataSource) => {
        vault.queries.push(source.query)
        return source.query === 'folderNoteCount' ? { count: vault.notes } : { count: vault.tasks.length, items: vault.tasks }
      },
      list: async () => [...vault.files.keys()].sort(),
      open: async (name: string) => ({ text: vault.files.get(name)!, page: parse(vault.files.get(name)!) }),
      save: async (name: string, text: string) => {
        parse(text)
        if (vault.files.has(name)) throw new Error('exists')
        vault.files.set(name, text)
      },
    }),
  }
})

const { default: LivePagesA2uiDialog } = await import('./live-pages-a2ui-dialog')

function previewRegion() {
  return screen.getByRole('region', { name: '預覽' })
}

describe('A2UI 即時頁面對話框', () => {
  beforeEach(() => {
    vault.files.clear()
    vault.notes = 7
    vault.tasks = ['寄信']
    vault.queries = []
    generate.impl = null
  })

  it('沒有設定模型時提示改用手動貼上', async () => {
    const { user } = renderV3(<LivePagesA2uiDialog onClose={() => undefined} />)
    await user.type(screen.getByRole('textbox', { name: '頁面需求' }), '做一頁 UAT 追蹤')
    await user.click(screen.getByRole('button', { name: '產生' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('請先設定主要模型，或貼上 A2UI JSONL 手動預覽。')
  })

  it('載入範例後依頁面檔宣告的資料來源查詢筆記庫並顯示', async () => {
    const { user } = renderV3(<LivePagesA2uiDialog onClose={() => undefined} />)
    await user.click(screen.getByRole('button', { name: '載入範例' }))
    const region = previewRegion()
    expect(await within(region).findByText('30 Projects 筆記數')).toBeInTheDocument()
    expect(within(region).getByText('7')).toBeInTheDocument()
    expect(within(region).getByRole('list', { name: '還沒勾掉的待辦' })).toHaveTextContent('寄信')
    expect(vault.queries).toEqual(['folderNoteCount', 'openVaultTasks'])
    expect(screen.getByRole('textbox', { name: 'A2UI 頁面檔（JSONL）' })).toHaveValue(EXAMPLE_PAGE_FILE)
  })

  it('貼上含未知元件的 JSONL 會顯示錯誤，不會崩潰；改好後可以預覽', async () => {
    const { user } = renderV3(<LivePagesA2uiDialog onClose={() => undefined} />)
    const source = screen.getByRole('textbox', { name: 'A2UI 頁面檔（JSONL）' })
    const bad = EXAMPLE_PAGE_FILE.replace('"component":"TodoList"', '"component":"Script"')
    fireEvent.change(source, { target: { value: bad } })
    await user.click(screen.getByRole('button', { name: '預覽' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('頁面不合規格')
    expect(within(previewRegion()).queryByText('30 Projects 筆記數')).not.toBeInTheDocument()

    fireEvent.change(source, { target: { value: EXAMPLE_PAGE_FILE } })
    await user.click(screen.getByRole('button', { name: '預覽' }))
    expect(await within(previewRegion()).findByText('30 Projects 筆記數')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('問題卡選擇存進頁面資料；存檔後改筆記再開，資料是最新的、回答保留', async () => {
    const { user } = renderV3(<LivePagesA2uiDialog onClose={() => undefined} />)
    await user.click(screen.getByRole('button', { name: '載入範例' }))
    await user.click(await screen.findByRole('button', { name: '下次更新' }))
    expect(screen.getByText('已記錄選擇：下次更新（只存在這個頁面）')).toBeInTheDocument()

    await user.type(screen.getByRole('textbox', { name: '頁面名稱' }), 'UAT 追蹤')
    await user.click(screen.getByRole('button', { name: '儲存新頁面' }))
    expect(await screen.findByText('已儲存 UAT 追蹤')).toBeInTheDocument()
    const saved = parsePageFile(vault.files.get('UAT 追蹤')!)
    expect((saved.messages[0] as { createSurface: { dataModel?: unknown } }).createSurface.dataModel).toEqual({ answers: { release: '下次更新' } })
    expect(vault.files.get('UAT 追蹤')).not.toContain('寄信')

    vault.notes = 8
    vault.tasks = ['閱讀', '回信']
    await user.selectOptions(screen.getByRole('combobox', { name: '已儲存的頁面' }), 'UAT 追蹤')
    await user.click(screen.getByRole('button', { name: '開啟頁面' }))
    const region = previewRegion()
    expect(await within(region).findByText('8')).toBeInTheDocument()
    expect(within(region).getByRole('list', { name: '還沒勾掉的待辦' })).toHaveTextContent('閱讀回信')
    expect(within(region).getByRole('button', { name: '下次更新' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('用 AI 產生時顯示模型輸出與 token 用量，產生的頁面可以存檔', async () => {
    generate.impl = async (_request, renderer, onText) => {
      const page = parsePageFile(EXAMPLE_PAGE_FILE)
      ;(onText as (raw: string) => void)('<a2ui>…</a2ui>')
      ;(renderer as { processMessages: (messages: unknown) => void }).processMessages(page.messages)
      return { raw: '<a2ui>…</a2ui>', page, usage: { input: 1200, output: 180 } }
    }
    const { user } = renderV3(<LivePagesA2uiDialog onClose={() => undefined} />)
    await user.type(screen.getByRole('textbox', { name: '頁面需求' }), '做一頁 UAT 追蹤')
    await user.click(screen.getByRole('button', { name: '產生' }))
    expect(await screen.findByText('輸入 1200／輸出 180 tokens')).toBeInTheDocument()
    expect(await within(previewRegion()).findByText('7')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'A2UI 頁面檔（JSONL）' })).toHaveValue(EXAMPLE_PAGE_FILE)
    expect(screen.getByText('<a2ui>…</a2ui>')).toBeInTheDocument()
  })
})
