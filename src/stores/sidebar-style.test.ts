import { describe, expect, it } from 'vitest'
import { DEFAULT_SIDEBAR_STYLE, parseSidebarStyle, SIDEBAR_STYLES } from '@/stores/sidebar-style'

describe('parseSidebarStyle（ALMNC-104.2）', () => {
  it('沒設定過時使用精簡單欄', () => {
    expect(DEFAULT_SIDEBAR_STYLE).toBe('compact')
    expect(parseSidebarStyle(null)).toBe('compact')
    expect(parseSidebarStyle(undefined)).toBe('compact')
  })

  it('存到無法辨識的值時使用精簡單欄', () => {
    expect(parseSidebarStyle('classic')).toBe('compact')
    expect(parseSidebarStyle('')).toBe('compact')
    expect(parseSidebarStyle(42)).toBe('compact')
  })

  it('圖示列＋面板完成後可以讀回（ALMNC-104.3）', () => {
    expect(parseSidebarStyle('rail')).toBe('rail')
    expect(parseSidebarStyle('compact')).toBe('compact')
  })

  it('選項是精簡單欄與圖示列＋面板', () => {
    expect(SIDEBAR_STYLES).toEqual(['compact', 'rail'])
  })
})
