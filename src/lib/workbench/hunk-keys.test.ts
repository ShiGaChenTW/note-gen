// @vitest-environment jsdom
// Fork（almanac ALMNC-122.11）：段落焦點模式的單鍵——只有焦點在某一段上才生效，換段不跨卡片。
import { afterEach, describe, expect, it } from 'vitest'
import { hunkFocusOf, hunkKeyAction, moveHunkFocus } from './hunk-keys'

afterEach(() => { document.body.innerHTML = '' })

describe('hunkKeyAction', () => {
  it('J／K（↓／↑）換段、A 接受、S 略過、R 退回；其他鍵不歸段落焦點模式', () => {
    expect(['j', 'J', 'ArrowDown', 'k', 'K', 'ArrowUp', 'a', 'A', 's', 'S', 'r', 'R'].map(hunkKeyAction))
      .toEqual(['next', 'next', 'next', 'prev', 'prev', 'prev', 'accept', 'accept', 'skip', 'skip', 'revert', 'revert'])
    for (const key of ['x', 'd', 'z', 'Enter', ' ', 'c', 't', '1']) expect(hunkKeyAction(key)).toBeNull()
  })
})

describe('hunkFocusOf／moveHunkFocus', () => {
  function render() {
    document.body.innerHTML = `
      <div data-card="c1"><button data-card-toggle>卡</button>
        <div data-hunk="0" tabindex="0"><button data-hunk-action="accept">接受這段</button></div>
        <div data-hunk="1" tabindex="0"></div>
      </div>
      <div data-card="c2"><div data-hunk="0" tabindex="0"></div></div>`
  }

  it('焦點在一段（或段裡的按鈕）上才是段落焦點模式', () => {
    render()
    const toggle = document.querySelector<HTMLElement>('[data-card-toggle]')!
    expect(hunkFocusOf(toggle)).toBeNull()
    expect(hunkFocusOf(window)).toBeNull()
    const button = document.querySelector<HTMLElement>('[data-hunk-action]')!
    expect(hunkFocusOf(button)).toMatchObject({ cardKey: 'c1', index: 0 })
  })

  it('換段停在同一張卡的頭尾，焦點跟著移動', () => {
    render()
    const first = document.querySelector<HTMLElement>('[data-card="c1"] [data-hunk="0"]')!
    const moved = moveHunkFocus(hunkFocusOf(first)!, 1)
    expect(moved?.dataset.hunk).toBe('1')
    expect(document.activeElement).toBe(moved)
    expect(moveHunkFocus(hunkFocusOf(moved)!, 1)?.dataset.hunk).toBe('1')
    expect(moveHunkFocus(hunkFocusOf(moved)!, -5)).toBe(first)
  })
})
