import emitter from '@/lib/emitter'
import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { emitTo } from '@tauri-apps/api/event'
import { WebviewWindow } from '@tauri-apps/api/webviewWindow'
import { Store } from '@tauri-apps/plugin-store'
import useSettingStore from '@/stores/setting'
import { QUICK_RECORD_WINDOW, type QuickRecordRequest, type QuickRecordResponse } from '@/lib/quick-record-window'
import { createQuickSourceSaver } from './quick-record-source'

// Fork（almanac ALMNC-83.4）：存成資料源，走新增資料源同一條路；同一個請求 id 只登錄一次。
const saveQuickSource = createQuickSourceSaver(async request => {
  const { addNewSource } = await import('@/lib/workbench/actions')
  return addNewSource(request)
})

let opening: Promise<void> | undefined

async function openQuickRecordWindow() {
  await invoke('remember_quick_record_foreground')
  const existing = await WebviewWindow.getByLabel(QUICK_RECORD_WINDOW)
  if (existing) {
    await existing.show()
    await existing.unminimize()
    await existing.setFocus()
    await emitTo(QUICK_RECORD_WINDOW, 'quick-record-open')
    return
  }

  const window = new WebviewWindow(QUICK_RECORD_WINDOW, {
    url: '/quick-record',
    title: 'Almanac Notes',
    width: 460,
    height: 460,
    minWidth: 320,
    minHeight: 320,
    center: true,
    resizable: true,
    dragDropEnabled: false,
  })
  await new Promise<void>((resolve, reject) => {
    void window.once('tauri://created', () => resolve())
    void window.once('tauri://error', event => reject(new Error(String(event.payload))))
  })
  await window.show()
  await window.unminimize()
  await window.setFocus()
}

export default async function initQuickRecordText() {
  const unlisten = await getCurrentWindow().listen<QuickRecordRequest>('quick-record-request', event => {
    const request = event.payload
    const respond = (response: Omit<QuickRecordResponse, 'id'>) =>
      emitTo(QUICK_RECORD_WINDOW, 'quick-record-response', { ...response, id: request.id })

    void (async () => {
      if (request.action === 'prepare') {
        const settings = useSettingStore.getState()
        const store = await Store.load('store.json')
        await respond({
          context: {
            autoReadClipboard: (await store.get<boolean>('autoReadClipboard')) ?? true,
            uiScale: settings.uiScale,
            appFontFamily: settings.appFontFamily,
            customThemeColors: settings.customThemeColors,
            target: 'source',
          },
        })
        return
      }

      // Fork（almanac ALMNC-111.9）：Classic 的「存成記錄」（選記錄標籤、建標籤）已移除，一律存成資料源。
      const content = request.text?.trim()
      if (request.action !== 'save' || request.target !== 'source' || !content) {
        await respond({ error: 'invalid' })
        return
      }
      await saveQuickSource({ id: request.id, text: content, pastedChars: request.pastedChars })
      await respond({ saved: true })
    })().catch(error => {
      console.error('Quick record request failed:', error)
      void respond({ error: 'failed' }).catch(console.error)
    })
  })

  const handleOpen = () => {
    if (opening) return
    opening = openQuickRecordWindow()
      .catch(error => { console.error('Failed to open quick record window:', error) })
      .finally(() => { opening = undefined })
  }
  emitter.on('quickRecordText', handleOpen)
  return () => {
    emitter.off('quickRecordText', handleOpen)
    unlisten()
  }
}
