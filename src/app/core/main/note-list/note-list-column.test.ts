// @vitest-environment jsdom
// Fork（almanac ALMNC-56.7，RPT-2026-009 A07）：中欄筆記清單可以用關閉鈕或 Esc 收起；中間面板從夠寬變成窄於 640 px 時自動收起。
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import zhTW from '../../../../../messages/zh-TW.json'
import { useUiModeStore } from '@/lib/fork-ui'
import { crossedBelow, NOTE_LIST_COLLAPSE_PX, useNoteListStore } from '@/lib/note-list/note-list'
import { MobileModeProvider } from '@/hooks/use-mobile'
import { linkExclusiveOverlays } from '@/lib/fork-overlays/exclusive'
import useDecideStore from '@/stores/decide'
import useWorkbenchStore from '@/stores/workbench'
import useVaultIndexStore from '@/stores/vault-index'
import type { IndexedNote } from '@/lib/vault-index/index-note'

await vi.hoisted(async () => {
  vi.stubGlobal('React', (await import('react')).default)
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
})

vi.mock('@/stores/article', async () => {
  const { create } = await import('zustand')
  return { default: create(() => ({ activeFilePath: '', setActiveFilePath: vi.fn(async () => {}) })) }
})
vi.mock('@/stores/note-marks', async () => {
  const { create } = await import('zustand')
  const none: string[] = []
  return { default: create(() => ({ load: async () => {} })), selectWorkspaceMarks: () => none }
})
vi.mock('@/stores/setting', async () => {
  const { create } = await import('zustand')
  return { default: create(() => ({ workspacePath: '' })) }
})
// ALMNC-120.9：工作台待審提案由測試直接給。
const decisions = vi.hoisted(() => ({ items: [] as unknown[] }))
vi.mock('@/lib/decide/use-decisions', () => ({ useDecisions: () => decisions.items }))
vi.mock('../sidebar-v3/use-vault-name', () => ({ useVaultName: () => 'MyVault' }))

const { NoteListColumn, focusAfterNoteListClose } = await import('./note-list-column')

// 清單虛擬化（ALMNC-56.3 P03）後 @tanstack/react-virtual 也會建 ResizeObserver：記下全部，找觀察中間面板的那一個。
let observers: { callback: ResizeObserverCallback, targets: Element[] }[] = []
class FakeResizeObserver {
  private entry: { callback: ResizeObserverCallback, targets: Element[] }
  constructor(callback: ResizeObserverCallback) {
    this.entry = { callback, targets: [] }
    observers.push(this.entry)
  }
  observe(target: Element) { this.entry.targets.push(target) }
  unobserve() {}
  disconnect() {}
}

const centerPanel = () => container.querySelector('[data-testid="center"]')!
const panelObserver = () => observers.find(entry => entry.targets.includes(centerPanel()))

function resize(width: number) {
  act(() => panelObserver()!.callback([{ contentRect: { width } } as ResizeObserverEntry], {} as ResizeObserver))
}

let container: HTMLDivElement
let root: Root

// jsdom 沒有版面：給捲動區一個高度，虛擬清單才畫得出看得到的那幾列。
const offsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!

beforeEach(() => {
  observers = []
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 600 })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  useUiModeStore.setState({ mode: 'v3' })
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  act(() => useNoteListStore.getState().show(''))
  act(() => root.render(h(NextIntlClientProvider, { locale: 'zh-TW', messages: zhTW, timeZone: 'Asia/Taipei', children: h('div', { 'data-testid': 'center' }, h(NoteListColumn)) })))
})

afterEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', offsetHeight)
  act(() => root.unmount())
  container.remove()
  act(() => useNoteListStore.getState().hide())
  useDecideStore.getState().hide()
  useWorkbenchStore.getState().closeDesk()
})

const list = () => container.querySelector<HTMLElement>('[data-note-list]')

describe('A07: closing the note list', () => {
  it('closes with the header close button', () => {
    const close = container.querySelector<HTMLButtonElement>('[data-testid="note-list-close"]')!
    expect(close.getAttribute('aria-label')).toBe('關閉筆記清單')
    act(() => close.click())
    expect(useNoteListStore.getState().visible).toBe(false)
    expect(list()).toBeNull()
  })

  it('closes with Esc from inside the list', () => {
    const close = container.querySelector<HTMLButtonElement>('[data-testid="note-list-close"]')!
    close.focus()
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    act(() => { close.dispatchEvent(event) })
    expect(event.defaultPrevented).toBe(true)
    expect(useNoteListStore.getState().visible).toBe(false)
  })

  it('關閉後焦點回到打開清單的控制項，不掉到 body（ALMNC-56 重跑稽核）', async () => {
    act(() => useNoteListStore.getState().hide())
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    act(() => useNoteListStore.getState().show('Work'))
    const close = container.querySelector<HTMLButtonElement>('[data-testid="note-list-close"]')!
    close.focus()
    act(() => close.click())
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 40)) })
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })

  it('打開它的控制項不在了：焦點回到編輯器', () => {
    const editor = document.createElement('div')
    editor.className = 'ProseMirror'
    editor.setAttribute('contenteditable', 'true')
    editor.tabIndex = 0
    document.body.append(editor)
    focusAfterNoteListClose(null)
    expect(document.activeElement).toBe(editor)
    editor.remove()
  })

  it('collapses when the centre panel shrinks below 640 px (e.g. the right sidebar opens)', () => {
    expect(panelObserver()).toBeDefined()
    resize(900)
    resize(700)
    expect(useNoteListStore.getState().visible).toBe(true)
    resize(600)
    expect(useNoteListStore.getState().visible).toBe(false)
  })

  it('stays open when opened while the panel is already narrow', () => {
    resize(560)
    resize(540)
    expect(useNoteListStore.getState().visible).toBe(true)
  })
})

describe('crossedBelow', () => {
  it('fires only when the width goes from ≥ threshold to < threshold', () => {
    expect(NOTE_LIST_COLLAPSE_PX).toBe(640)
    expect(crossedBelow(null, 500)).toBe(false)
    expect(crossedBelow(800, 700)).toBe(false)
    expect(crossedBelow(640, 639)).toBe(true)
    expect(crossedBelow(900, 400)).toBe(true)
    expect(crossedBelow(500, 400)).toBe(false)
    expect(crossedBelow(400, 900)).toBe(false)
  })
})

// ALMNC-56.3 P03：清單虛擬化；自動存檔只把存檔的那一則搬到最上面。
describe('P03: virtualised list with incremental updates', () => {
  const note = (path: string, mtime: number) => ({ path, mtime }) as unknown as IndexedNote
  const titles = () => [...container.querySelectorAll('[data-note-list] li button span:first-child')].map(node => node.textContent)

  afterEach(() => act(() => useVaultIndexStore.getState().reset('')))

  it('V12: an empty folder shows the shared V3 empty state', () => {
    act(() => useVaultIndexStore.getState().replaceAll(new Map()))
    const empty = container.querySelector('[data-note-list] [data-slot="empty-state"]')
    expect(empty?.textContent).toBe(zhTW.sidebarV3.noteList.empty)
  })

  it('renders only the rows near the viewport, not the whole vault', () => {
    const notes = new Map(Array.from({ length: 400 }, (_, index) => [`n${index}.md`, note(`n${index}.md`, 1000 + index)] as const))
    act(() => useVaultIndexStore.getState().replaceAll(notes))
    const rows = container.querySelectorAll('[data-note-list] li')
    expect(container.querySelector('[data-note-list] header span')?.textContent).toBe('400')
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.length).toBeLessThan(50)
    expect(rows[0].getAttribute('aria-setsize')).toBe('400')
    expect(titles()[0]).toBe('n399')
  })

  it('moves an autosaved note to the top through the vault change log', () => {
    act(() => useVaultIndexStore.getState().replaceAll(new Map([
      ['a.md', note('a.md', 100)], ['b.md', note('b.md', 200)], ['c.md', note('c.md', 300)],
    ])))
    expect(titles()).toEqual(['c', 'b', 'a'])
    act(() => useVaultIndexStore.getState().upsert([note('a.md', 400)]))
    expect(useVaultIndexStore.getState().changeLog.at(-1)).toMatchObject({ upserted: ['a.md'], removed: [] })
    expect(titles()).toEqual(['a', 'c', 'b'])
    act(() => useVaultIndexStore.getState().remove(['c.md']))
    expect(titles()).toEqual(['a', 'b'])
  })
})


describe('ALMNC-54.22 note selection', () => {
  beforeEach(() => act(() => useVaultIndexStore.getState().replaceAll(new Map(
    ['a.md', 'b.md', 'c.md'].map((path, index) => [path, { path, mtime: index } as IndexedNote]),
  ))))
  afterEach(() => act(() => useVaultIndexStore.getState().reset('')))

  it('spreads checked notes together into the workbench desk', () => {
    const unlink = linkExclusiveOverlays([useNoteListStore, useDecideStore])
    try {
      const select = container.querySelector<HTMLButtonElement>('[data-testid="note-list-select"]')!
      act(() => select.click())
      const spread = container.querySelector<HTMLButtonElement>('[data-testid="note-list-spread"]')!
      expect(spread.disabled).toBe(true)
      for (const name of ['a', 'c']) {
        act(() => container.querySelector<HTMLInputElement>(`input[type="checkbox"][aria-label="${name}"]`)!.click())
      }
      expect(spread.disabled).toBe(false)
      act(() => spread.click())
      expect(useDecideStore.getState().visible).toBe(true)
      expect(useNoteListStore.getState().visible).toBe(false)
      expect(useWorkbenchStore.getState().desk).toMatchObject({
        open: true,
        materials: [{ kind: 'note', path: 'c.md' }, { kind: 'note', path: 'a.md' }],
      })
    } finally { unlink() }
  })

  it('keeps the selection control out of classic and mobile layouts', () => {
    act(() => useUiModeStore.setState({ mode: 'classic' }))
    expect(list()).toBeNull()
    act(() => useUiModeStore.setState({ mode: 'v3' }))
    act(() => root.render(h(NextIntlClientProvider, {
      locale: 'zh-TW', messages: zhTW, timeZone: 'Asia/Taipei',
      children: h(MobileModeProvider, { mobile: true, children: h(NoteListColumn) }),
    })))
    expect(container.querySelector('[data-testid="note-list-select"]')).toBeNull()
  })
})

// ALMNC-79.5：V3 目前開著的那篇用「選中浮起」，和側欄一致
describe('ALMNC-79.5: selected row', () => {
  const note = (path: string, mtime: number) => ({ path, mtime }) as unknown as IndexedNote
  it('raises the open note row in V3', async () => {
    const notes = new Map([['a.md', note('a.md', 1)], ['b.md', note('b.md', 2)]] as const)
    act(() => useVaultIndexStore.getState().replaceAll(new Map(notes)))
    const article = (await import('@/stores/article')).default as unknown as { setState: (state: { activeFilePath: string }) => void }
    act(() => article.setState({ activeFilePath: 'a.md' }))
    const current = container.querySelector<HTMLElement>('[data-note-list] button[aria-current="true"]')!
    expect(current.textContent).toContain('a')
    expect(current.className).toContain('v3:bg-sel')
    const other = [...container.querySelectorAll<HTMLElement>('[data-note-list] button')].find(button => button.textContent?.startsWith('b'))!
    expect(other.className).not.toContain('bg-sel')
    act(() => article.setState({ activeFilePath: '' }))
  })
})


// ALMNC-120.9：專案資料夾的篩選分頁（進行中 · 有提案 · 已封存）
describe('ALMNC-120.9: project filter', () => {
  const project = (path: string, mtime: number, status?: string) =>
    ({ path, mtime, frontmatter: { type: 'project', ...(status ? { status } : {}) } }) as unknown as IndexedNote
  const titles = () => [...container.querySelectorAll('[data-note-list] li button span:first-child')].map(node => node.textContent)
  const filterButtons = () => [...container.querySelectorAll<HTMLButtonElement>('[data-testid="project-filter"] button')]

  beforeEach(() => {
    decisions.items = [{ status: 'wait', preview: { type: 'file', path: '30 Projects/暫停.md' } }]
    act(() => useVaultIndexStore.getState().replaceAll(new Map([
      ['30 Projects/進行中.md', project('30 Projects/進行中.md', 50, 'active')],
      ['30 Projects/暫停.md', project('30 Projects/暫停.md', 40, 'paused')],
      ['30 Projects/舊.md', project('30 Projects/舊.md', 30)],
      ['30 Projects/封存.md', project('30 Projects/封存.md', 20, 'archived')],
      ['30 Projects/完成.md', project('30 Projects/完成.md', 10, 'done')],
      ['30 Projects/說明.md', { path: '30 Projects/說明.md', mtime: 60, frontmatter: null } as unknown as IndexedNote],
    ])))
  })
  afterEach(() => {
    decisions.items = []
    act(() => useVaultIndexStore.getState().reset(''))
  })

  it('其他資料夾不顯示篩選分頁', () => {
    expect(container.querySelector('[data-testid="project-filter"]')).toBeNull()
  })

  it('專案資料夾顯示三個分頁與數字，預設進行中，切換後只列該類', () => {
    act(() => useNoteListStore.getState().show('30 Projects'))
    expect(filterButtons().map(button => button.textContent)).toEqual(['進行中3', '有提案1', '已封存2'])
    expect(filterButtons()[0].getAttribute('aria-pressed')).toBe('true')
    expect(titles()).toEqual(['進行中', '暫停', '舊'])
    expect(container.querySelector('[data-note-list] header span')?.textContent).toBe('3')
    act(() => filterButtons()[1].click())
    expect(titles()).toEqual(['暫停'])
    act(() => filterButtons()[2].click())
    expect(titles()).toEqual(['封存', '完成'])
  })

  it('分頁沒有符合的專案時顯示該分頁的空狀態', () => {
    decisions.items = []
    act(() => useNoteListStore.getState().show('30 Projects'))
    act(() => filterButtons()[1].click())
    expect(container.querySelector('[data-note-list] [data-slot="empty-state"]')?.textContent).toBe(zhTW.sidebarV3.noteList.projectFilter.empty.proposed)
  })
})
