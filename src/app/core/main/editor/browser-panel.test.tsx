// @vitest-environment jsdom
// Fork（almanac ALMNC-97.6）：瀏覽器分頁的原生 webview 疊在畫面最上層、不能跟著動畫，也蓋得住選單。
// 這裡把 browser_* 指令記下來，檢查三種文件切換樣式各切換 10 次後：
// - 瀏覽器不是作用中分頁時 webview 藏起來；
// - 切換動畫期間不會顯示，動畫結束後先量大小（browser_set_bounds）再顯示；
// - 每次顯示前最後一次 set_bounds 一定是動畫結束後的位置（不會閃到動畫中或疊卡展開時的位置）；
// - A、C 展開疊卡、B 打開「全部」選單時 webview 藏起來，關掉後量完大小再還原。
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, renderV3, screen } from '@/test/render-v3'
import useArticleStore from '@/stores/article'
import useBrowserLibraryStore from '@/stores/browser'
import { useDocSwitcherStore, type DocSwitcherStyle } from '@/stores/doc-switcher'
import type { TabInfo } from './tab-bar'
import { DocSwitcher } from './doc-switcher/doc-switcher'
import { BrowserPanel } from './browser-panel'

const invokeMock = vi.hoisted(() => vi.fn())

vi.mock('@tauri-apps/api/core', () => ({ invoke: invokeMock }))
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async () => () => {}) }))
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: vi.fn() }))
// 工具列上的記錄連結需要 Next router，跟 webview 無關，換成空元件
vi.mock('@/app/core/main/mark/control-link', () => ({ ControlLink: () => null }))
vi.mock('@/lib/check', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/check')>(),
  checkIsTauri: () => true,
}))

const URL = 'https://example.com/'
const TABS: TabInfo[] = [
  { id: 'note-1', path: '筆記一.md', name: '筆記一.md', isFolder: false, kind: 'file' },
  { id: 'web', path: URL, name: '範例網頁', isFolder: false, kind: 'browser', url: URL },
  { id: 'note-2', path: '筆記二.md', name: '筆記二.md', isFolder: false, kind: 'file' },
]
const TITLE: Record<string, string> = { 'note-1': '筆記一', web: '範例網頁', 'note-2': '筆記二' }

type Rect = { x: number; y: number; width: number; height: number }
/** 動畫結束後 webview 該在的位置。 */
const SETTLED: Rect = { x: 240, y: 96, width: 720, height: 600 }
/** 動畫進行中量到的位置（卡片還在滑）。 */
const MOVING: Rect = { x: 268, y: 132, width: 692, height: 564 }
/** A、C 疊卡展開時，前面那張往下（往右）讓位後的位置。 */
const EXPANDED: Rect = { x: 296, y: 168, width: 664, height: 528 }

function layoutRect(): Rect {
  const { animating, expanded } = useDocSwitcherStore.getState()
  return animating ? MOVING : expanded ? EXPANDED : SETTLED
}

function Harness() {
  const [active, setActive] = useState('note-1')
  const noop = () => {}
  return (
    <DocSwitcher tabs={TABS} activeTabId={active} onSwitch={setActive} onClose={noop} onPin={noop} onUnpin={noop} onCloseOthers={noop} onCloseAll={noop} onMoveToNewWindow={noop}>
      <div>
        {TABS.map(tab => (
          <div key={tab.id} style={{ display: tab.id === active ? 'flex' : 'none' }}>
            {tab.kind === 'browser'
              ? <BrowserPanel tabId={tab.id} url={URL} visible={active === tab.id} />
              : <p>{TITLE[tab.id]}的內容</p>}
          </div>
        ))}
      </div>
    </DocSwitcher>
  )
}

type NativeCall = { cmd: string; args: Record<string, unknown> }
const nativeCalls = (): NativeCall[] => invokeMock.mock.calls
  .filter(([cmd]) => cmd === 'browser_set_bounds' || cmd === 'browser_set_visible' || cmd === 'browser_create')
  .map(([cmd, args]) => ({ cmd: cmd as string, args: args as Record<string, unknown> }))
const boundsOf = (call: NativeCall): Rect => ({ x: call.args.x as number, y: call.args.y as number, width: call.args.width as number, height: call.args.height as number })
const isShow = (call: NativeCall) => call.cmd === 'browser_set_visible' && call.args.visible === true
const isHide = (call: NativeCall) => call.cmd === 'browser_set_visible' && call.args.visible === false

/** 讓計時器（含 requestAnimationFrame）往前走，並把 invoke 的 promise 鏈跑完。 */
async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}
/**
 * 等到一切落定：動畫 300ms＋等 webview 回來 60ms；樣式 A、C 點卡後還要再等 300ms 自動收合、收合本身又是一段動畫。
 */
const settle = () => advance(800)

async function click(element: HTMLElement) {
  await act(async () => { fireEvent.click(element) })
}

/** Radix DropdownMenu 用 pointerdown 打開。 */
async function openMenu(trigger: HTMLElement) {
  await act(async () => {
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: 'mouse' })
  })
}

async function switchTo(style: DocSwitcherStyle, id: string) {
  if (style === 'folder') {
    await click(screen.getByRole('tab', { name: new RegExp(`^${TITLE[id]}，`) }))
    return
  }
  await click(screen.getByRole('button', { name: '展開疊卡' }))
  await advance(100)
  await click(screen.getByRole('button', { name: new RegExp(`^${TITLE[id]}，`) }))
}

/** 每次 webview 顯示前，最後一次 set_bounds（或建立時的位置）都要是動畫結束後的位置。 */
function expectEveryShowAtSettledBounds(calls: NativeCall[]) {
  let lastBounds: Rect | null = null
  for (const call of calls) {
    if (call.cmd === 'browser_set_bounds' || call.cmd === 'browser_create') lastBounds = boundsOf(call)
    if (isShow(call)) expect(lastBounds).toEqual(SETTLED)
  }
}

function lastVisibility(calls: NativeCall[]): boolean | undefined {
  const last = [...calls].reverse().find(call => call.cmd === 'browser_set_visible')
  return last ? last.args.visible === true : undefined
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'Date'] })
  invokeMock.mockReset()
  invokeMock.mockImplementation(async (cmd: string) => {
    if (cmd === 'browser_snapshot') return 'data:image/png;base64,AAAA'
    if (cmd === 'browser_history_state') return { canGoBack: false, canGoForward: false }
    if (cmd === 'browser_get_url') return URL
    return undefined
  })
  // jsdom 沒有 Web Animations；樣式 A、C 換篇的淡入用到它
  if (!Element.prototype.animate) {
    Object.defineProperty(Element.prototype, 'animate', { configurable: true, writable: true, value: () => ({ cancel() {}, finished: Promise.resolve() }) })
  }
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => {
    const { x, y, width, height } = layoutRect()
    return { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height, toJSON: () => ({}) } as DOMRect
  })
  // 讓樣式 B 的標籤列放不下三張，出現「全部」選單
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(240)
  useBrowserLibraryStore.setState({ loaded: true, history: [], bookmarks: [], load: async () => {}, recordVisit: async () => {} })
  useArticleStore.setState({ updateBrowserTab: async () => {} } as never)
  useDocSwitcherStore.setState({ expanded: false, animating: false, cycleTargetId: null, recency: ['note-1', 'web', 'note-2'] })
})

afterEach(async () => {
  await settle()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

async function mount(style: DocSwitcherStyle) {
  useDocSwitcherStore.setState({ style })
  const result = renderV3(<Harness />)
  await settle()
  return result
}

describe.each<DocSwitcherStyle>(['folder', 'stack', 'fan'])('BrowserPanel 在文件切換樣式 %s', (style) => {
  it('切換 10 次：不在最前面時藏起來、動畫中不顯示、每次顯示都在動畫結束後的位置', async () => {
    await mount(style)
    // 一開始瀏覽器分頁在後面，還沒建立原生 webview
    expect(invokeMock).not.toHaveBeenCalledWith('browser_create', expect.anything())

    const targets = ['web', 'note-2', 'web', 'note-1', 'web', 'note-2', 'web', 'note-1', 'note-2', 'web']
    let previous = 'note-1'
    for (const target of targets) {
      const before = nativeCalls().length
      await switchTo(style, target)
      // 動畫中：不能顯示；瀏覽器剛被換掉時要立刻藏起來
      await advance(50)
      const during = nativeCalls().slice(before)
      expect(during.some(isShow)).toBe(false)
      if (previous === 'web') expect(during.some(isHide)).toBe(true)

      await settle()
      const calls = nativeCalls()
      expectEveryShowAtSettledBounds(calls)
      if (target === 'web') {
        // 動畫結束後先量大小再顯示
        expect(lastVisibility(calls)).toBe(true)
        const after = calls.slice(before)
        const showIndex = after.findLastIndex(isShow)
        const boundsIndex = after.findLastIndex(call => call.cmd === 'browser_set_bounds' || call.cmd === 'browser_create')
        expect(boundsIndex).toBeGreaterThanOrEqual(0)
        expect(boundsIndex).toBeLessThan(showIndex)
        expect(boundsOf(after[boundsIndex])).toEqual(SETTLED)
      } else if (calls.some(call => call.cmd === 'browser_create')) {
        expect(lastVisibility(calls)).toBe(false)
      }
      // 切換器的作用中分頁確實換過去了
      if (style === 'folder') expect(screen.getByRole('tab', { name: new RegExp(`^${TITLE[target]}，`), selected: true })).toBeTruthy()
      else expect(screen.getByRole('button', { name: `關閉「${TITLE[target]}」` })).toBeTruthy()
      previous = target
    }

    const calls = nativeCalls()
    // 原生 webview 一建立就看得到，建立時的位置也必須是動畫結束後的位置
    const creates = calls.filter(call => call.cmd === 'browser_create')
    expect(creates).toHaveLength(1)
    expect(boundsOf(creates[0])).toEqual(SETTLED)
    // 動畫中量到的位置一次都不該送出去
    expect(calls.filter(call => call.cmd === 'browser_set_bounds').map(boundsOf)).not.toContainEqual(MOVING)
    expect(boundsOf(calls.findLast(call => call.cmd === 'browser_set_bounds' || call.cmd === 'browser_create')!)).toEqual(SETTLED)
    expect(lastVisibility(calls)).toBe(true)
  })
})

describe('BrowserPanel 遇到切換器的浮層', () => {
  it.each<'stack' | 'fan'>(['stack', 'fan'])('樣式 %s 展開疊卡時藏起 webview（留網頁截圖），收合後量完大小再顯示', async (style) => {
    await mount(style)
    await switchTo(style, 'web')
    await settle()
    expect(lastVisibility(nativeCalls())).toBe(true)

    const before = nativeCalls().length
    await click(screen.getByRole('button', { name: '展開疊卡' }))
    await settle()
    expect(lastVisibility(nativeCalls())).toBe(false)
    expect(invokeMock).toHaveBeenCalledWith('browser_snapshot', { tabId: 'web' })
    // 展開期間不會顯示，也不會被搬到展開後的位置再顯示
    await advance(1000)
    expect(nativeCalls().slice(before).some(isShow)).toBe(false)

    await click(screen.getByRole('button', { name: '收合疊卡' }))
    await advance(50)
    expect(nativeCalls().slice(before).some(isShow)).toBe(false)
    await settle()
    const calls = nativeCalls()
    expect(lastVisibility(calls)).toBe(true)
    expectEveryShowAtSettledBounds(calls)
  })

  it('樣式 B 打開「全部」選單時藏起 webview，關掉後還原', async () => {
    await mount('folder')
    await switchTo('folder', 'web')
    await settle()
    expect(lastVisibility(nativeCalls())).toBe(true)

    await openMenu(screen.getByRole('button', { name: /^全部 3/ }))
    expect(screen.getByRole('menu')).toBeTruthy()
    await advance(50)
    expect(lastVisibility(nativeCalls())).toBe(false)

    await act(async () => { fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' }) })
    await settle()
    expect(screen.queryByRole('menu')).toBeNull()
    const calls = nativeCalls()
    expect(lastVisibility(calls)).toBe(true)
    expectEveryShowAtSettledBounds(calls)
  })
})
