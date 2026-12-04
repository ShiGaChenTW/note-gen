// Fork（almanac ALMNC-122.2）：全頁畫面的外框不是捲動容器（overflow-clip），只有頁面自己的內容區捲。
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PageSurface } from './page-ui'

describe('PageSurface 外框不捲動', () => {
  it('用 overflow-clip，不用會被焦點捲走的 overflow-hidden／auto', () => {
    render(<PageSurface label="總覽"><div>內容</div></PageSurface>)
    const surface = screen.getByRole('region', { name: '總覽' })
    expect(surface).toHaveAttribute('data-page-surface')
    expect(surface.className).toContain('overflow-clip')
    expect(surface.className).not.toMatch(/overflow-(hidden|auto|scroll|y-auto)/)
  })
})
