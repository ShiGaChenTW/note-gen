// @vitest-environment jsdom
// Fork（almanac ALMNC-122.11）：提案詳情的逐段差異——每段「接受這段／略過」，底部按鈕字跟著實際會套用的段數。
import { act, createElement as h, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import messages from '../../../../../messages/zh-TW.json'
import type { HunkTarget } from '@/lib/decide/hunks'

await vi.hoisted(async () => {
  vi.stubGlobal('React', (await import('react')).default)
})
// 收集提案與任務中心會拉進 Tauri；這裡只測畫面與選段狀態。
vi.mock('@/lib/agent-tasks', () => ({ useAgentTaskStore: (select: (state: { tasks: [] }) => unknown) => select({ tasks: [] }) }))
vi.mock('@/stores/collect', () => ({ default: (select: (state: { items: [] }) => unknown) => select({ items: [] }) }))

const { HunkList, useHunkAcceptLabel } = await import('./hunk-review')
const { default: useHunkReviewStore } = await import('@/stores/hunk-review')

const BEFORE = '# 步行與健康\n\n一般建議至少一萬步。\n\n## 相關\n'
const AFTER = '# 步行與健康\n\n7,000 步後效益趨緩。\n\n## 相關\n- [[健康]]\n'
const target: HunkTarget = { source: 'change', change: { target: 'note', path: '知識/步行與健康.md', before: BEFORE, after: AFTER }, total: 2 }

let container: HTMLDivElement
let root: Root
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  useHunkReviewStore.getState().clear('k')
  act(() => root.unmount())
  container.remove()
})

function render(node: ReactNode) {
  act(() => root.render(h(NextIntlClientProvider, { locale: 'zh-TW', messages, children: node })))
}

function Label({ value }: { value: HunkTarget | null }) {
  return h('span', { 'data-testid': 'label' }, useHunkAcceptLabel('k', value))
}

describe('HunkList', () => {
  it('列出每一段（檔名、第 N 段、差異），預設全部接受；略過一段後按鈕字變「接受 1 段」，全略過變「略過整張」', () => {
    render(h('div', null, h(HunkList, { cardKey: 'k', target }), h(Label, { value: target })))
    const hunks = [...container.querySelectorAll<HTMLElement>('[data-testid="card-hunk"]')]
    expect(hunks).toHaveLength(2)
    expect(hunks[0].textContent).toContain('步行與健康')
    expect(hunks[0].textContent).toContain('第 1 段')
    expect(hunks[0].textContent).toContain('- 一般建議至少一萬步。')
    expect(hunks[0].textContent).toContain('+ 7,000 步後效益趨緩。')
    expect(hunks[1].textContent).toContain('+ - [[健康]]')
    expect(hunks.map(hunk => hunk.dataset.accepted)).toEqual(['true', 'true'])
    expect(container.querySelector('[data-testid="label"]')?.textContent).toBe('接受 2 段')

    act(() => hunks[1].querySelector<HTMLButtonElement>('[data-hunk-action="skip"]')!.click())
    expect(useHunkReviewStore.getState().skipped.k).toEqual([1])
    expect(container.querySelectorAll<HTMLElement>('[data-testid="card-hunk"]')[1].dataset.accepted).toBe('false')
    expect(container.querySelector('[data-testid="label"]')?.textContent).toBe('接受 1 段')

    act(() => hunks[0].querySelector<HTMLButtonElement>('[data-hunk-action="skip"]')!.click())
    expect(container.querySelector('[data-testid="label"]')?.textContent).toBe('略過整張')

    act(() => hunks[1].querySelector<HTMLButtonElement>('[data-hunk-action="accept"]')!.click())
    expect(useHunkReviewStore.getState().skipped.k).toEqual([0])
    expect(container.querySelector('[data-testid="label"]')?.textContent).toBe('接受 1 段')
  })

  it('不能逐段審核的卡沒有覆寫的按鈕字', () => {
    render(h(Label, { value: null }))
    expect(container.querySelector('[data-testid="label"]')?.textContent).toBe('')
  })
})
