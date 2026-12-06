// @vitest-environment jsdom
// Fork（almanac ALMNC-111.7）：從系統匣打開的對話框（trayRecordOpen 分派的事件），在新介面是新增資料源：
// 存連結、貼上的文字走 addNewSource（進工作台資料源清單），不寫記錄；classic 照舊存成記錄。
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import messages from '../../../../../messages/zh-TW.json'
import common from '../../../../../messages/common/zh-TW.json'
import { useUiModeStore } from '@/lib/fork-ui'
import { trayRecordOpen } from '@/lib/tray/tray-record-routing'

await vi.hoisted(async () => {
  vi.stubGlobal('React', (await import('react')).default)
})

vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }))
vi.mock('@/db/marks', () => ({ insertMark: vi.fn(async () => ({ lastInsertId: 7 })) }))
vi.mock('@/lib/link-capture', () => ({ captureLink: vi.fn() }))
vi.mock('@/lib/web-capture/images', () => ({ localizeCapturedImages: vi.fn(), removeLinkAssetGroup: vi.fn() }))
vi.mock('./use-record-completion', () => ({ useRecordCompletion: () => vi.fn() }))
vi.mock('./record-save-target', () => ({ RecordSaveTarget: () => null }))
vi.mock('./todo-form', () => ({ TodoForm: () => null }))
vi.mock('@/lib/workbench/actions', () => ({
  addNewSource: vi.fn(async () => 'src:1'),
  newSourceType: vi.fn(() => 'external'),
  registerRecordText: vi.fn(async () => undefined),
}))
vi.mock('@/lib/workbench/open', () => ({ openAddSource: vi.fn(), openWorkbench: vi.fn(), openNewDocument: vi.fn() }))
vi.mock('@/lib/workbench/use-workbench', () => ({ useCommanderName: () => 'Leo' }))
vi.mock('@/lib/source-import/rss-store', () => ({ default: { getState: () => ({ subscribe: vi.fn() }) } }))
vi.mock('@/lib/source-import/import-files', () => ({
  DROP_EXTENSIONS: { email: ['eml'], meeting: ['vtt'] },
  MEETING_EXTENSIONS: ['vtt'],
  extensionOf: (name: string) => name.split('.').pop() ?? '',
  pickImportFiles: vi.fn(async () => []),
  readDroppedFiles: vi.fn(async () => []),
  importEmailFiles: vi.fn(),
  importMeetingFiles: vi.fn(),
}))
vi.mock('@/stores/mark', () => ({ default: () => ({ addQueue: vi.fn(), setQueue: vi.fn(), removeQueue: vi.fn() }) }))
vi.mock('@/stores/recording', () => ({ default: () => ({ isRecording: false, recordingDuration: 0 }) }))
vi.mock('@/stores/setting', () => ({ default: Object.assign(() => ({}), { getState: () => ({ recordSaveTargetMode: 'current' }) }) }))
vi.mock('@/stores/tag', () => {
  const state = { currentTagId: 1, tags: [], fetchTags: async () => undefined, initTags: async () => undefined }
  return { default: Object.assign(() => state, { getState: () => state }) }
})

const { UnifiedRecordDialog } = await import('./unified-record-dialog')
const { default: emitter } = await import('@/lib/emitter')
const { addNewSource } = await import('@/lib/workbench/actions')
const { openWorkbench } = await import('@/lib/workbench/open')
const { insertMark } = await import('@/db/marks')
const { captureLink } = await import('@/lib/link-capture')

let container: HTMLDivElement
let root: Root

const flush = (ms = 0) => act(async () => { await new Promise(resolve => setTimeout(resolve, ms)) })
const dialog = () => document.body.querySelector('[role="dialog"]')
const textarea = () => document.body.querySelector('textarea') as HTMLTextAreaElement

async function openFromTray(action: string, v3: boolean) {
  const routed = trayRecordOpen(action, v3)!
  act(() => emitter.emit(routed.event, routed.payload))
  await flush(60)
}

/** 貼上一段文字：先觸發 paste（對話框記下貼上字數），再改值。 */
async function paste(value: string) {
  const area = textarea()
  await act(async () => {
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => value } })
    area.dispatchEvent(event)
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, value)
    area.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function save() {
  const buttons = [...document.body.querySelectorAll('[role="dialog"] button')]
  const saveButton = buttons.find(entry => /^(擷取並儲存|儲存.+)$/.test(entry.textContent?.trim() ?? ''))
  expect(saveButton).toBeDefined()
  await act(async () => (saveButton as HTMLButtonElement).click())
  await flush()
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.mocked(addNewSource).mockClear()
  vi.mocked(openWorkbench).mockClear()
  vi.mocked(insertMark).mockClear()
  vi.mocked(captureLink).mockClear()
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  act(() => root.render(h(NextIntlClientProvider, { locale: 'zh-TW', messages: { ...messages, common }, timeZone: 'Asia/Taipei', children: h(UnifiedRecordDialog) })))
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('系統匣記錄動作（ALMNC-111.7）', () => {
  it('新介面：系統匣「記連結」打開新增資料源，存的連結進工作台資料源清單，不寫記錄', async () => {
    useUiModeStore.setState({ mode: 'v3' })
    await openFromTray('record-link', true)
    expect(dialog()?.textContent).toContain(messages.workbench.add.title)
    await paste('https://example.com/post')
    await save()
    expect(addNewSource).toHaveBeenCalledWith(expect.objectContaining({ type: 'link', content: 'https://example.com/post' }))
    expect(openWorkbench).toHaveBeenCalledWith('sources', 'src:1')
    expect(insertMark).not.toHaveBeenCalled()
    expect(captureLink).not.toHaveBeenCalled()
  })

  it('新介面：系統匣「記文字」貼上的文字存成資料源（帶貼上字數），不寫記錄', async () => {
    useUiModeStore.setState({ mode: 'v3' })
    await openFromTray('record-text', true)
    expect(dialog()?.textContent).toContain(messages.workbench.add.title)
    await paste('會議重點：下週交報價')
    await save()
    expect(addNewSource).toHaveBeenCalledWith(expect.objectContaining({ type: 'text', content: '會議重點：下週交報價', pastedChars: 10 }))
    expect(openWorkbench).toHaveBeenCalledWith('sources', 'src:1')
    expect(insertMark).not.toHaveBeenCalled()
  })

  it('classic：系統匣「記文字」照舊打開記錄對話框、存成記錄', async () => {
    useUiModeStore.setState({ mode: 'classic' })
    await openFromTray('record-text', false)
    expect(dialog()?.textContent).toContain(messages.record.mark.unified.title)
    await paste('classic 的一段話')
    await save()
    expect(insertMark).toHaveBeenCalledWith(expect.objectContaining({ type: 'text', content: 'classic 的一段話' }))
    expect(addNewSource).not.toHaveBeenCalled()
  })
})
