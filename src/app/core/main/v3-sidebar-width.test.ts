// Fork（almanac ALMNC-122.3）：V3 側欄分隔線的鍵盤調寬與上下限。
import { describe, expect, it, vi } from 'vitest'
import { keyboardWidth } from '@/hooks/use-drag-width'
import { handleSeparatorPxKeyDown, type SeparatorPxResize } from '@/components/ui/resizable'
import { V3_LEFT_MAX_PX, V3_LEFT_MIN_PX, V3_MAIN_MIN_PX, v3LeftMaxPx } from './v3-sidebar-width'

function keyEvent(key: string, init: Partial<Pick<KeyboardEvent, 'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey' | 'defaultPrevented'>> = {}) {
  const event = {
    key, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, defaultPrevented: false, ...init,
    preventDefault: vi.fn(() => { event.defaultPrevented = true }),
  }
  return event as unknown as KeyboardEvent & { preventDefault: ReturnType<typeof vi.fn> }
}

describe('keyboardWidth', () => {
  it('左右鍵每次 16px，Shift 48px', () => {
    expect(keyboardWidth('ArrowRight', false, 240, 200, 400)).toBe(256)
    expect(keyboardWidth('ArrowLeft', false, 240, 200, 400)).toBe(224)
    expect(keyboardWidth('ArrowRight', true, 240, 200, 400)).toBe(288)
    expect(keyboardWidth('ArrowLeft', true, 240, 200, 400)).toBe(200)
  })

  it('Home／End 跳到最窄／最寬', () => {
    expect(keyboardWidth('Home', false, 300, 200, 400)).toBe(200)
    expect(keyboardWidth('End', false, 300, 200, 400)).toBe(400)
  })

  it('夾在上下限之間', () => {
    expect(keyboardWidth('ArrowLeft', false, 205, 200, 400)).toBe(200)
    expect(keyboardWidth('ArrowLeft', false, 200, 200, 400)).toBe(200)
    expect(keyboardWidth('ArrowRight', false, 395, 200, 400)).toBe(400)
    expect(keyboardWidth('ArrowRight', true, 400, 200, 400)).toBe(400)
  })

  it('其他鍵不處理', () => {
    expect(keyboardWidth('Enter', false, 240, 200, 400)).toBeNull()
    expect(keyboardWidth('ArrowUp', false, 240, 200, 400)).toBeNull()
    expect(keyboardWidth('a', false, 240, 200, 400)).toBeNull()
  })
})

describe('handleSeparatorPxKeyDown', () => {
  const make = (valueNow: number, max = V3_LEFT_MAX_PX): SeparatorPxResize & { onResize: ReturnType<typeof vi.fn> } =>
    ({ valueNow, min: V3_LEFT_MIN_PX, max, onResize: vi.fn() })

  it('調寬並攔下事件（函式庫看到 defaultPrevented 就不再用 5% 的步距處理）', () => {
    const px = make(240)
    const event = keyEvent('ArrowRight')
    expect(handleSeparatorPxKeyDown(event, px)).toBe(true)
    expect(event.preventDefault).toHaveBeenCalled()
    expect(px.onResize).toHaveBeenCalledWith(256)
  })

  it('Home 到 200px（不是收起側欄），End 到目前上限', () => {
    const px = make(300, 320)
    handleSeparatorPxKeyDown(keyEvent('Home'), px)
    handleSeparatorPxKeyDown(keyEvent('End'), px)
    expect(px.onResize.mock.calls).toEqual([[200], [320]])
  })

  it('已在上下限時攔下按鍵但不再調寬', () => {
    const atMin = make(200)
    const left = keyEvent('ArrowLeft')
    expect(handleSeparatorPxKeyDown(left, atMin)).toBe(true)
    expect(left.preventDefault).toHaveBeenCalled()
    expect(atMin.onResize).not.toHaveBeenCalled()

    const atMax = make(400)
    handleSeparatorPxKeyDown(keyEvent('End'), atMax)
    expect(atMax.onResize).not.toHaveBeenCalled()
  })

  it('Enter、修飾鍵組合、已被處理的事件交給別人', () => {
    const px = make(240)
    for (const event of [keyEvent('Enter'), keyEvent('ArrowRight', { metaKey: true }), keyEvent('ArrowRight', { defaultPrevented: true })]) {
      expect(handleSeparatorPxKeyDown(event, px)).toBe(false)
      expect(event.preventDefault).not.toHaveBeenCalled()
    }
    expect(px.onResize).not.toHaveBeenCalled()
  })
})

describe('v3LeftMaxPx：右欄主內容保底寬度', () => {
  it('中、右面板的百分比最小寬度比 480px 大時以它為準（760px 時 552px → 208px）', () => {
    expect(v3LeftMaxPx(760, 552)).toBe(208)
    expect(v3LeftMaxPx(760, 300)).toBe(280)
    expect(v3LeftMaxPx(1360, 680)).toBe(V3_LEFT_MAX_PX)
    expect(v3LeftMaxPx(600, 552)).toBe(V3_LEFT_MIN_PX)
  })

  it('寬視窗時上限是 400px', () => {
    expect(v3LeftMaxPx(1360)).toBe(V3_LEFT_MAX_PX)
    expect(v3LeftMaxPx(V3_LEFT_MAX_PX + V3_MAIN_MIN_PX)).toBe(V3_LEFT_MAX_PX)
  })

  it('窄視窗時壓低側欄上限，右欄留 480px', () => {
    expect(v3LeftMaxPx(800)).toBe(800 - V3_MAIN_MIN_PX)
    expect(800 - v3LeftMaxPx(800)).toBe(V3_MAIN_MIN_PX)
  })

  it('再窄也不低於側欄最窄 200px', () => {
    expect(v3LeftMaxPx(600)).toBe(V3_LEFT_MIN_PX)
  })

  it('量不到寬度時沿用 400px', () => {
    expect(v3LeftMaxPx(0)).toBe(V3_LEFT_MAX_PX)
    expect(v3LeftMaxPx(Number.NaN)).toBe(V3_LEFT_MAX_PX)
  })
})
