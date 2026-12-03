// @vitest-environment jsdom
// Fork（almanac ALMNC-79.4）：今天頁參考圖風格——行程是圓角色塊、不用左側線條；週列選中日浮起。
// ALMNC-113.1：總覽改一欄式，日誌段落、今天要完成卡片、右欄清單都拿掉了；06–24 時間軸與週列元件保留給計畫頁日檢視，這裡只驗它們的樣式。
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import zhTW from '../../../../../messages/zh-TW.json'
import { buildTimeline } from '@/lib/today-v3/layout'
import { collectTasks } from '@/lib/vault-index/index-core'
import { indexNote } from '@/lib/vault-index/index-note'

await vi.hoisted(async () => {
  vi.stubGlobal('React', (await import('react')).default)
})
vi.mock('@tauri-apps/plugin-store', () => ({
  Store: { load: async () => ({ get: async () => undefined, set: vi.fn(), save: vi.fn() }) },
}))

const NOW = new Date(2026, 10, 24, 9, 0)
const at = (hour: number, minute = 0) => new Date(2026, 10, 24, hour, minute).getTime()
const tasks = collectTasks([indexNote('Daily/2026-11-24.md', '- [ ] 交 Q4 預算表初稿 📅 2026-11-24 ⏰ 15:00', 1)])
const view = buildTimeline({
  now: NOW,
  dailyNote: null,
  tasks,
  events: [{ id: 'e1', title: '規格討論', start: at(13), end: at(14, 20), allDay: false, calendar: 'Work' }],
})

const { Timeline } = await import('./timeline')
const { DateCell } = await import('@/components/v3/date-navigation')

let container: HTMLDivElement
let root: Root

function render(node: ReturnType<typeof h>) {
  act(() => root.render(h(NextIntlClientProvider, { locale: 'zh-TW', messages: zhTW, timeZone: 'Asia/Taipei', children: node })))
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  Element.prototype.scrollIntoView = vi.fn()
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

it('draws timeline blocks as rounded fills with no side line, time on its own line when tall', () => {
  render(h(Timeline, { view, dayKey: '2026-11-24', onOpenTask: vi.fn(), noAccess: false }))
  const blocks = [...container.querySelectorAll<HTMLElement>('[data-testid="today-v3-timeline"] [data-kind]')]
  expect(blocks.length).toBeGreaterThan(0)
  for (const block of blocks) {
    expect(block.className).toContain('rounded-(--r-row)')
    expect(block.className).not.toMatch(/(^|\s)border(-l)?(-\d)?(\s|$)/)
  }
  const meeting = blocks.find(block => block.textContent?.includes('規格討論'))!
  expect(meeting.querySelector('.font-mono')!.className).toContain('block')
})

// ALMNC-120 S4：選中日改成 brand 實心（不再用 selected-raised）
it('fills the selected day in the week strip with the brand colour', () => {
  render(h(DateCell, { day: '24', weekday: '二', selected: true }))
  const className = container.querySelector('button')!.className
  expect(className).toContain('bg-brand')
  expect(className).not.toContain('selected-raised')
})
