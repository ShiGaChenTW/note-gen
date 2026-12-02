import { describe, expect, it } from 'vitest'
import { RAIL_WIDTH_PX, sidebarWidthSpec } from './width'

describe('sidebarWidthSpec（ALMNC-104.3）', () => {
  it('精簡單欄沿用原本的寬度紀錄：預設 240，200–400', () => {
    expect(sidebarWidthSpec('compact')).toEqual({ key: 'almanac:left-sidebar-width', fallback: 240, min: 200, max: 400 })
  })

  it('圖示列＋面板另外記寬度，預設 48＋232，面板可調範圍和精簡單欄一樣', () => {
    expect(RAIL_WIDTH_PX).toBe(48)
    expect(sidebarWidthSpec('rail')).toEqual({ key: 'almanac:left-sidebar-width-rail', fallback: 280, min: 248, max: 448 })
  })
})
