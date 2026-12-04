// @vitest-environment jsdom
// Fork（almanac ALMNC-122.2）：捲動層檢查。jsdom 沒有版面，scrollHeight／clientHeight 用屬性替身。
import { describe, expect, it } from 'vitest'
import { isScrollLayer, scrollLayersOf } from './scroll-layers'

function box(element: HTMLElement, overflowY: string, scrollHeight: number, clientHeight: number, scrollTop = 0) {
  element.style.overflowY = overflowY
  Object.defineProperty(element, 'scrollHeight', { configurable: true, value: scrollHeight })
  Object.defineProperty(element, 'clientHeight', { configurable: true, value: clientHeight })
  element.scrollTop = scrollTop
  return element
}

describe('isScrollLayer', () => {
  it('只有 overflow 允許捲動且內容超出時才算一層', () => {
    expect(isScrollLayer('auto', 900, 400)).toBe(true)
    expect(isScrollLayer('scroll', 900, 400)).toBe(true)
    expect(isScrollLayer('hidden', 900, 400)).toBe(false)
    expect(isScrollLayer('clip', 900, 400)).toBe(false)
    expect(isScrollLayer('auto', 400, 400)).toBe(false)
    // 小數像素的誤差不算超出
    expect(isScrollLayer('auto', 401, 400)).toBe(false)
  })
})

describe('scrollLayersOf', () => {
  it('外框不捲、只有內容區捲時只回報一層', () => {
    document.body.innerHTML = '<div id="surface"><header></header><div data-testid="content"><p id="target"></p></div></div>'
    box(document.getElementById('surface')!, 'clip', 600, 600)
    box(document.querySelector<HTMLElement>('[data-testid=content]')!, 'auto', 3000, 500, 2500)
    expect(scrollLayersOf(document.getElementById('target')!)).toEqual([{ label: 'div[data-testid=content]', scrollTop: 2500 }])
  })

  it('巢狀捲動會回報兩層（由內而外）', () => {
    document.body.innerHTML = '<div id="outer"><div id="inner"><p id="target"></p></div></div>'
    box(document.getElementById('outer')!, 'auto', 1200, 600)
    box(document.getElementById('inner')!, 'scroll', 3000, 500)
    expect(scrollLayersOf(document.getElementById('target')!).map(layer => layer.label)).toEqual(['div#inner', 'div#outer'])
  })

  it('overflow-hidden 的外框即使內容超出也不算捲動層', () => {
    document.body.innerHTML = '<div id="surface"><p id="target"></p></div>'
    box(document.getElementById('surface')!, 'hidden', 3000, 600)
    expect(scrollLayersOf(document.getElementById('target')!)).toEqual([])
  })
})
