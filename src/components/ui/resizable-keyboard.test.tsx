// Fork（almanac ALMNC-122.3）：真實的 react-resizable-panels 分隔線上，pxResize 先攔下方向鍵、aria-value* 改用 px。
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup, type SeparatorPxResize } from './resizable'

vi.mock('@/lib/fork-ui', () => ({ useUiV3: () => true }))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

function render(pxResize: SeparatorPxResize | undefined) {
  act(() => {
    root.render(
      <ResizablePanelGroup orientation="horizontal">
        <ResizablePanel id="left" defaultSize="30%" collapsible collapsedSize="0%" />
        <ResizableHandle aria-label="調整側欄寬度" pxResize={pxResize} />
        <ResizablePanel id="right" defaultSize="70%" />
      </ResizablePanelGroup>,
    )
  })
  return container.querySelector<HTMLElement>('[data-slot="resizable-handle"]')!
}

describe('ResizableHandle pxResize', () => {
  it('可聚焦、有 separator 角色與 px 的 aria 值', async () => {
    const handle = render({ valueNow: 240, min: 200, max: 400, onResize: () => {} })
    await act(async () => {})
    expect(handle.getAttribute('role')).toBe('separator')
    expect(handle.tabIndex).toBe(0)
    expect(handle.getAttribute('aria-orientation')).toBe('vertical')
    expect(handle.getAttribute('aria-label')).toBe('調整側欄寬度')
    expect(handle.getAttribute('aria-valuenow')).toBe('240')
    expect(handle.getAttribute('aria-valuemin')).toBe('200')
    expect(handle.getAttribute('aria-valuemax')).toBe('400')

    // 函式庫重寫成百分比時，再寫回 px
    handle.setAttribute('aria-valuenow', '30')
    await act(async () => {})
    expect(handle.getAttribute('aria-valuenow')).toBe('240')
  })

  it('方向鍵與 Home／End 照 px 調寬，且事件被攔下', () => {
    const onResize = vi.fn()
    const handle = render({ valueNow: 240, min: 200, max: 400, onResize })
    for (const key of ['ArrowRight', 'ArrowLeft', 'Home', 'End']) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      handle.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
    }
    expect(onResize.mock.calls).toEqual([[256], [224], [200], [400]])
  })

  it('Tab 不攔，焦點照常移走', () => {
    const onResize = vi.fn()
    const handle = render({ valueNow: 240, min: 200, max: 400, onResize })
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    handle.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
    expect(onResize).not.toHaveBeenCalled()
  })
})
