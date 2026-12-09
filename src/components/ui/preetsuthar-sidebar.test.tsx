import { describe, expect, it, vi } from 'vitest'
import { renderV3, screen } from '@/test/render-v3'
import { Sidebar } from './preetsuthar-sidebar'

describe('21st Sidebar：Almanac 嵌入模式', () => {
  it('呈現真實的標頭、導覽、筆記樹及底部入口，導覽回呼只執行一次', async () => {
    const open = vi.fn()
    const { user } = renderV3(
      <Sidebar embedded header={<h2>Almanac Notes</h2>}
        navigation={<nav aria-label="主導覽"><button onClick={open}>知識</button></nav>}
        footer={<button>設定</button>}>
        <section aria-label="筆記庫">專案筆記</section>
      </Sidebar>,
    )
    expect(screen.getByRole('heading', { name: 'Almanac Notes' })).toBeVisible()
    expect(screen.getAllByRole('navigation', { name: '主導覽' })).toHaveLength(1)
    expect(screen.getByRole('region', { name: '筆記庫' })).toBeVisible()
    expect(screen.getByRole('button', { name: '設定' })).toBeVisible()
    expect(screen.queryByText('HextaUI')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Main Content' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '知識' }))
    expect(open).toHaveBeenCalledOnce()
  })
})
