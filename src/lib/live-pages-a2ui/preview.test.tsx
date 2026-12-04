import { act } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderV3, screen } from '@/test/render-v3'
import { EXAMPLE_PAGE_FILE, parsePageFile, snapshotPageData } from './page-file'
import { createLivePageRenderer, LivePageSurface, showLivePage } from './preview'

const query = vi.fn(async (source: { query: string }) => source.query === 'folderNoteCount'
  ? { count: 7 }
  : { count: 2, items: ['寄信', '閱讀'] })

describe('A2UI 即時頁面畫面', () => {
  it('三個元件依資料來源顯示：數字卡、待辦清單與問題卡', async () => {
    const renderer = createLivePageRenderer(() => undefined)
    renderV3(<LivePageSurface renderer={renderer} />)
    const errors = await act(() => showLivePage(renderer, parsePageFile(EXAMPLE_PAGE_FILE), query))
    expect(errors).toEqual([])

    expect(screen.getByText('30 Projects 筆記數')).toBeInTheDocument()
    expect(screen.getByText('7')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
    const list = screen.getByRole('list', { name: '還沒勾掉的待辦' })
    expect(list).toHaveTextContent('寄信')
    expect(list).toHaveTextContent('閱讀')
    expect(screen.getByRole('group', { name: 'D1 刪除修正何時裝進正式版？' })).toBeInTheDocument()
  })

  it('問題卡的選擇只送出 action、存進頁面資料，不呼叫任何查詢以外的動作', async () => {
    const onAction = vi.fn()
    const renderer = createLivePageRenderer(onAction)
    const page = parsePageFile(EXAMPLE_PAGE_FILE)
    const { user } = renderV3(<LivePageSurface renderer={renderer} />)
    await act(() => showLivePage(renderer, page, query))
    query.mockClear()

    await user.click(screen.getByRole('button', { name: '下次更新' }))
    expect(screen.getByRole('button', { name: '下次更新' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '今天' })).toHaveAttribute('aria-pressed', 'false')
    expect(onAction).toHaveBeenCalledOnce()
    expect(onAction.mock.calls[0][0]).toMatchObject({ name: 'answer', sourceComponentId: 'release', context: { choice: '下次更新' } })
    expect(query).not.toHaveBeenCalled()

    const data = renderer.model.surfacesMap.get('uat')!.dataModel.get('/')
    expect(snapshotPageData(data, page.dataSources)).toEqual({ answers: { release: '下次更新' } })
  })

  it('資料來源查詢失敗時回報是哪一個，畫面其餘部分照常顯示', async () => {
    const renderer = createLivePageRenderer(() => undefined)
    renderV3(<LivePageSurface renderer={renderer} />)
    const failing = async (source: { query: string }) => {
      if (source.query === 'folderNoteCount') throw new Error('missing folder')
      return { count: 1, items: ['寄信'] }
    }
    const errors = await act(() => showLivePage(renderer, parsePageFile(EXAMPLE_PAGE_FILE), failing))
    expect(errors).toEqual([{ path: '/projectNotes', message: 'missing folder' }])
    expect(screen.getByRole('list', { name: '還沒勾掉的待辦' })).toHaveTextContent('寄信')
  })
})
