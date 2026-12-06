// almanac ALMNC-111.7：V3 設定不再有記錄（顯示、存放標籤、補全、類型順序）與範本頁。
import { describe, expect, it } from 'vitest'
import { fallbackSettingSection, isSettingSectionVisible, settingSections } from './settings-dialog'

describe('record and template settings retired from the new UI (ALMNC-111.7)', () => {
  it('lists neither record nor template among the new-UI settings pages', () => {
    const v3Pages = settingSections.filter(section => isSettingSectionVisible(section))
    expect(v3Pages).not.toContain('record')
    expect(v3Pages).not.toContain('template')
  })

  it('sends an old link to the record or template page to general in the new UI', () => {
    expect(fallbackSettingSection('record')).toBe('general')
    expect(fallbackSettingSection('template')).toBe('general')
  })
})
