// Fork（almanac ALMNC-122.8）：提案詳情的「夥伴讀過的內容」chip——總數、點了打開、已刪除的不可點、舊提案不顯示。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, waitFor } from '@testing-library/react'
import { renderV3, screen } from '@/test/render-v3'
import { ReadChips } from './read-chips'

const mocks = vi.hoisted(() => ({
  getSource: vi.fn(async (id: string) => id === 'S-gone' ? undefined : { id: id === 'S-old' ? 'S-new' : id }),
  noteExists: vi.fn(async (path: string) => path !== 'Gone.md'),
  revealInFileTree: vi.fn(async () => {}),
  setActiveFilePath: vi.fn(async () => {}),
  openWorkbench: vi.fn(),
  emit: vi.fn(),
}))

vi.mock('@/db/v3-sources', () => ({ getSource: mocks.getSource }))
vi.mock('@/lib/daily/note-io', () => ({ noteExists: mocks.noteExists, revealInFileTree: mocks.revealInFileTree }))
vi.mock('@/lib/workbench/open', () => ({ openWorkbench: mocks.openWorkbench }))
vi.mock('@/stores/article', () => ({ default: { getState: () => ({ setActiveFilePath: mocks.setActiveFilePath }) } }))
vi.mock('@/lib/emitter', () => ({ default: { emit: mocks.emit } }))

describe('ReadChips', () => {
  beforeEach(() => vi.clearAllMocks())

  it('舊提案沒有紀錄時不顯示這一區', () => {
    renderV3(<ReadChips items={undefined} />)
    expect(screen.queryByTestId('read-chips')).toBeNull()
  })

  it('每項一個 chip 並顯示總數；已刪除的來源不可點並註明', async () => {
    renderV3(<ReadChips items={[
      { kind: 'search', query: '節拍' },
      { kind: 'source', sourceId: 'S-old', label: '逐字稿' },
      { kind: 'source', sourceId: 'S-gone', label: '舊網頁' },
      { kind: 'note', path: 'IE/A.md' },
      { kind: 'note', path: 'Gone.md' },
    ]} />)
    expect(screen.getByTestId('read-chips-total').textContent).toBe('夥伴讀過 5 項')
    expect(screen.getAllByTestId('read-chip')).toHaveLength(5)
    await waitFor(() => expect(screen.getAllByTestId('read-chip').filter(chip => chip.dataset.missing)).toHaveLength(2))
    const missing = screen.getAllByTestId('read-chip').filter(chip => chip.dataset.missing)
    for (const chip of missing) {
      expect(chip.tagName).toBe('SPAN')
      expect(chip.textContent).toContain('（已刪除）')
    }
    // 搜尋沒有可打開的對象。
    expect(screen.getAllByTestId('read-chip')[0].tagName).toBe('SPAN')
  })

  it('點資料源打開工作台資料源分頁（用目前的編號），點筆記在編輯器打開', async () => {
    renderV3(<ReadChips items={[{ kind: 'source', sourceId: 'S-old', label: '逐字稿' }, { kind: 'moc', path: 'IE/領域.md' }]} />)
    await waitFor(() => expect(mocks.getSource).toHaveBeenCalled())
    await waitFor(() => expect(mocks.noteExists).toHaveBeenCalled())
    // 存在檢查回來後才換成目前的編號：點到換好為止。
    await waitFor(() => {
      fireEvent.click(screen.getAllByTestId('read-chip')[0])
      expect(mocks.openWorkbench).toHaveBeenCalledWith('sources', 'src:S-new')
    })
    fireEvent.click(screen.getAllByTestId('read-chip')[1])
    await waitFor(() => expect(mocks.setActiveFilePath).toHaveBeenCalledWith('IE/領域.md', true, { createIfMissing: false }))
    expect(mocks.revealInFileTree).toHaveBeenCalledWith('IE/領域.md')
    expect(mocks.emit).toHaveBeenCalledWith('show-editor')
  })

  it('記了但沒讀任何東西時說明', () => {
    renderV3(<ReadChips items={[]} />)
    expect(screen.getByTestId('read-chips-total').textContent).toBe('夥伴這次沒有讀筆記庫的內容')
  })
})
