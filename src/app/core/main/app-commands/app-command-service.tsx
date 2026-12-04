'use client'

// Fork（almanac ALMNC-122.6）：V3 的 App 指令鍵盤處理與 macOS 原生選單。由 fork-services.tsx 掛一次。
// 鍵位、選單項目都來自 src/lib/commands/app-commands.ts 這一份清單：
//  - window capture 階段比對清單，命中就執行並攔下，不讓舊的處理（空白分頁 ⌘N 等）重複執行。
//  - 原生選單由清單產生（Rust 的 set_app_menu）。macOS 上選單的 accelerator 會先接走按鍵，
//    所以選單事件回來時，在目前焦點上重送一次同樣的按鍵，讓鍵盤處理統一在這裡（⌘K 遇到編輯器選取時讓給插入連結也照舊）。
import { useEffect } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { useTranslations } from 'next-intl'
import { useUiV3 } from '@/lib/fork-ui'
import { checkIsTauri } from '@/lib/check'
import { listenTauriEvent } from '@/lib/tauri-event-listener'
import { isEditorTarget } from '@/lib/anywhere/context'
import { useInitialSetupStore } from '@/stores/initial-setup'
import {
  APP_COMMANDS, buildMenuSpec, findAppCommand, keyCode, parseKeys, type AppCommandId,
} from '@/lib/commands/app-commands'
import { runAppCommand } from '@/lib/commands/run-app-command'
import { ShortcutsOverview } from './shortcuts-overview'

/** 焦點在筆記編輯器裡、而且有選取文字（⌘K 這時是插入連結）。 */
export function editorHasSelection(target: EventTarget | null): boolean {
  if (!isEditorTarget(target)) return false
  const selection = typeof document === 'undefined' ? null : document.getSelection()
  return Boolean(selection && !selection.isCollapsed && selection.toString().length > 0)
}

/** 設定頁錄製快捷鍵時，按鍵要交給錄製框，不能被這裡攔走。 */
function isShortcutRecorder(target: EventTarget | null): boolean {
  const element = target as { closest?: (selector: string) => unknown } | null
  return typeof element?.closest === 'function' && Boolean(element.closest('[data-shortcut-recorder]'))
}

/** 選單事件回來時，在目前焦點上重送清單裡的按鍵。 */
export function replayCommandKeys(id: AppCommandId) {
  const command = APP_COMMANDS.find(item => item.id === id)
  if (!command) return
  const { modifiers, key } = parseKeys(command.keys)
  const target = document.activeElement ?? document.body
  target.dispatchEvent(new KeyboardEvent('keydown', {
    key: key.length === 1 ? key.toLowerCase() : key,
    code: keyCode(key),
    metaKey: modifiers.has('Mod'),
    ctrlKey: modifiers.has('Ctrl'),
    altKey: modifiers.has('Alt'),
    shiftKey: modifiers.has('Shift'),
    bubbles: true,
    cancelable: true,
    composed: true,
  }))
}

export function AppCommandService() {
  const isUiV3 = useUiV3()
  const t = useTranslations('appCommands')

  useEffect(() => {
    if (!isUiV3) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || useInitialSetupStore.getState().visible || isShortcutRecorder(event.target)) return
      const command = findAppCommand(event, { editorHasSelection: editorHasSelection(event.target) })
      if (!command) return
      // capture 階段先接走，舊的處理（空白分頁 ⌘N、編輯器 ⌘K 插入連結等）不再收到
      event.preventDefault()
      event.stopPropagation()
      void runAppCommand(command.id)
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true })
  }, [isUiV3])

  useEffect(() => {
    if (!checkIsTauri()) return
    const items = isUiV3 ? buildMenuSpec(id => t(`titles.${id}`)) : []
    const titles = {
      file: t('menus.file'), edit: t('menus.edit'), view: t('menus.view'), window: t('menus.window'), help: t('menus.help'), closeTab: t('menus.closeTab'),
    }
    void invoke('set_app_menu', { items, titles }).catch(error => console.error('Failed to build app menu:', error))
  }, [isUiV3, t])

  useEffect(() => {
    if (!isUiV3 || !checkIsTauri()) return
    let disposed = false
    const unlistenPromise = listenTauriEvent<string>('app-menu-command', event => {
      if (disposed) return
      const id = event.payload.replace(/^app-command:/, '') as AppCommandId
      replayCommandKeys(id)
    })
    void unlistenPromise.catch(error => console.error('Failed to listen for app menu commands:', error))
    return () => {
      disposed = true
      void unlistenPromise.then(unlisten => unlisten()).catch(() => undefined)
    }
  }, [isUiV3])

  if (!isUiV3) return null
  return <ShortcutsOverview />
}
