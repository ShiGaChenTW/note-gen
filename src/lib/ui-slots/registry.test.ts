import { describe, expect, it } from 'vitest'
import en from '../../../messages/en.json'
import zh from '../../../messages/zh.json'
import zhTW from '../../../messages/zh-TW.json'
import { validateUiSlotSource } from './programs'
import { DOMAIN_PAGE_DEFAULT_SOURCE } from './domain-page-program'
import { uiSlotPath } from './files'
import { findUiSlot, resolveUiSlot, UI_SLOTS } from './registry'

describe('UI slot 登記表', () => {
  it('總覽、領域總覽兩個區塊插槽與領域頁版面（整頁，ALMNC-110.3），id 固定且不重複', () => {
    expect(UI_SLOTS.map(slot => slot.id)).toEqual(['overview-below-status', 'domain-overview', 'domain-page'])
    expect(UI_SLOTS.map(slot => slot.kind)).toEqual(['block', 'block', 'page'])
    expect(new Set(UI_SLOTS.map(slot => slot.id)).size).toBe(UI_SLOTS.length)
    for (const slot of UI_SLOTS) expect(slot.id).toMatch(/^[a-z][a-z0-9-]*$/)
  })

  it('每個插槽都有中文名稱、所在畫面，與三種語系都能解析的預設內容', () => {
    expect(findUiSlot('domain-overview')?.name).toBe('領域總覽')
    for (const slot of UI_SLOTS) {
      expect(slot.name).toMatch(/\p{Script=Han}/u)
      expect(slot.screen).toMatch(/\p{Script=Han}/u)
      for (const locale of ['zh-TW', 'zh', 'en']) {
        const source = slot.defaultSource(locale)
        expect(validateUiSlotSource(slot.id, source), `${slot.id} ${locale}`).toBeNull()
        expect(source).not.toMatch(/Query\(|Mutation\(/)
      }
    }
  })

  it('領域頁版面的預設內容＝原生畫面的順序，跟元件庫產生的一樣', () => {
    expect(findUiSlot('domain-page')?.defaultSource('zh-TW')).toBe(DOMAIN_PAGE_DEFAULT_SOURCE)
  })

  it('檔案放在 .notegen/slots/<id>.openui，未登記的 id 不給路徑', () => {
    expect(uiSlotPath('overview-below-status')).toBe('.notegen/slots/overview-below-status.openui')
    expect(() => uiSlotPath('../live-pages/x')).toThrow()
    expect(findUiSlot('missing')).toBeUndefined()
  })

  it.each([['en', en], ['zh', zh], ['zh-TW', zhTW]] as const)('%s 有每個插槽的區塊名稱', (_locale, messages) => {
    for (const slot of UI_SLOTS) {
      expect((messages.uiSlots.slots as Record<string, string>)[slot.id]).toBeTruthy()
    }
  })
})

describe('畫面名稱對應插槽（ALMNC-110.2）', () => {
  const resolved = (screen: string) => {
    const match = resolveUiSlot(screen)
    return match.status === 'matched' ? match.slot.id : match.status === 'ambiguous' ? match.candidates.map(slot => slot.id) : 'none'
  }

  it.each([
    ['總覽', 'overview-below-status'],
    ['总览', 'overview-below-status'],
    ['總覽的區塊', 'overview-below-status'],
    ['「總覽」頁', 'overview-below-status'],
    ['Overview', 'overview-below-status'],
    ['overview-below-status', 'overview-below-status'],
    ['領域總覽', 'domain-overview'],
    ['領域頁', 'domain-overview'],
    ['每個領域頁下面那塊', 'domain-overview'],
    ['Domain Overview', 'domain-overview'],
    ['领域总览', 'domain-overview'],
    ['領域頁版面', 'domain-page'],
    ['把領域頁版面的重點結論移到最上面', 'domain-page'],
    ['Domain page layout', 'domain-page'],
  ])('「%s」對到 %s', (screen, id) => {
    expect(resolved(screen)).toBe(id)
  })

  it('「領域總覽」裡的「總覽」不算總覽；同時提到兩個畫面是多個候選', () => {
    expect(resolved('把領域總覽改成先列待釐清問題')).toBe('domain-overview')
    expect(resolved('總覽和領域頁')).toEqual(['overview-below-status', 'domain-overview'])
  })

  it('只在可用的插槽裡對應（整頁子旗標關閉時不列入 domain-page）', () => {
    const blocks = UI_SLOTS.filter(slot => slot.kind === 'block')
    const match = resolveUiSlot('領域頁版面', blocks)
    expect(match.status === 'matched' && match.slot.id).toBe('domain-overview')
  })

  it('對不到：空白、行事曆、不存在的畫面', () => {
    expect(resolved('')).toBe('none')
    expect(resolved('  ')).toBe('none')
    expect(resolved('行事曆')).toBe('none')
    expect(resolved('設定頁')).toBe('none')
  })
})
