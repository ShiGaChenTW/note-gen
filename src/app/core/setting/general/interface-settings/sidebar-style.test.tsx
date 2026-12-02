import { afterEach, describe, expect, it } from 'vitest'
import { renderV3, screen } from '@/test/render-v3'
import { SIDEBAR_STYLE_KEY, useSidebarStyleStore } from '@/stores/sidebar-style'
import { SidebarStyleSettings } from './sidebar-style'

describe('SidebarStyleSettings（ALMNC-104.2）', () => {
  afterEach(() => {
    useSidebarStyleStore.getState().setStyle('compact')
    localStorage.removeItem(SIDEBAR_STYLE_KEY)
  })

  it('顯示「側欄樣式」與兩個選項，預設選精簡單欄', () => {
    renderV3(<SidebarStyleSettings />)
    expect(screen.getByRole('radiogroup', { name: '側欄樣式' })).toBeVisible()
    expect(screen.getByRole('radio', { name: '精簡單欄' })).toBeChecked()
    expect(screen.getByRole('radio', { name: '圖示列＋面板' })).toBeVisible()
  })

  it('圖示列版面完成後可以選，立即生效並存到這台電腦（ALMNC-104.3）', async () => {
    const { user } = renderV3(<SidebarStyleSettings />)
    const rail = screen.getByRole('radio', { name: '圖示列＋面板' })
    expect(rail).toBeEnabled()
    await user.click(rail)
    expect(useSidebarStyleStore.getState().style).toBe('rail')
    expect(localStorage.getItem(SIDEBAR_STYLE_KEY)).toBe('rail')
    expect(rail).toBeChecked()
  })

  it('選擇後立即生效並存到這台電腦', async () => {
    useSidebarStyleStore.setState({ style: 'rail' })
    const { user } = renderV3(<SidebarStyleSettings />)
    await user.click(screen.getByRole('radio', { name: '精簡單欄' }))
    expect(useSidebarStyleStore.getState().style).toBe('compact')
    expect(localStorage.getItem(SIDEBAR_STYLE_KEY)).toBe('compact')
  })
})
