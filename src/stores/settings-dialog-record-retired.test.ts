// almanac ALMNC-111.7：V3 設定不再有記錄（顯示、存放標籤、補全、類型順序）與範本頁；classic 照舊。
import { describe, expect, it } from 'vitest'
import { fallbackSettingSection, isSettingSectionVisible, settingSections } from './settings-dialog'

describe('record and template settings retired from the new UI (ALMNC-111.7)', () => {
  it('lists neither record nor template among the new-UI settings pages', () => {
    const v3Pages = settingSections.filter(section => isSettingSectionVisible(section, true))
    expect(v3Pages).not.toContain('record')
    expect(v3Pages).not.toContain('template')
  })

  it('keeps both pages in classic', () => {
    const classicPages = settingSections.filter(section => isSettingSectionVisible(section, false))
    expect(classicPages).toEqual(expect.arrayContaining(['record', 'template']))
  })

  it('sends an old link to the record or template page to general in the new UI', () => {
    expect(fallbackSettingSection('record', true)).toBe('general')
    expect(fallbackSettingSection('template', true)).toBe('general')
    expect(fallbackSettingSection('record', false)).toBe('record')
    expect(fallbackSettingSection('template', false)).toBe('template')
  })
})
