import { describe, expect, it } from 'vitest'
import en from '../../../messages/en.json'
import zh from '../../../messages/zh.json'
import zhTW from '../../../messages/zh-TW.json'
import { defaultEditorShortcuts, editorShortcutDefinitions } from '@/config/editor-shortcuts'
import { mergeEditorShortcuts } from '@/lib/editor-shortcut-utils'
import { DEFAULT_GLOBAL_SHORTCUTS, migrateGlobalShortcuts } from '@/stores/shortcut'
import {
  APP_COMMANDS, LISTED_SHORTCUTS, buildMenuSpec, eventMatchesKeys, findAppCommand, formatKeys, fromEditorShortcut,
  fromGlobalShortcut, paletteShortcut, toAccelerator,
} from './app-commands'

function key(code: string, keyValue: string, modifiers: Partial<Record<'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey', boolean>> = {}) {
  return { code, key: keyValue, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...modifiers }
}

const normalize = (keys: string) => formatKeys(keys)

describe('指令清單：鍵位不重複', () => {
  it('App 指令、一覽列出的鍵、書背、全域快捷鍵之間沒有重複鍵位', () => {
    const bookSpine = editorShortcutDefinitions.filter(item => item.group === 'panes').map(item => fromEditorShortcut(item.defaultShortcut))
    const global = DEFAULT_GLOBAL_SHORTCUTS.map(item => fromGlobalShortcut(item.value))
    const all = [...APP_COMMANDS.map(item => item.keys), ...LISTED_SHORTCUTS.map(item => item.keys), ...bookSpine, ...global].map(normalize)
    const duplicates = all.filter((value, index) => all.indexOf(value) !== index)
    expect(duplicates).toEqual([])
  })

  it('和編輯器預設鍵位重疊的只有刻意共用的兩個：⌘K（有選取時插入連結）、⌘F（編輯器裡搜尋）', () => {
    const editor = new Map(defaultEditorShortcuts.filter(item => item.value && !['pullNextPane', 'pushActivePane', 'newBookSpinePane', 'closeBookSpinePane', 'toggleBookSpinePanes'].includes(item.id))
      .map(item => [normalize(fromEditorShortcut(item.value)), item.id]))
    const overlaps = [...APP_COMMANDS.map(item => item.keys), ...LISTED_SHORTCUTS.map(item => item.keys)]
      .map(normalize)
      .filter(value => editor.has(value))
      .map(value => `${value}=${editor.get(value)}`)
    expect(overlaps.sort()).toEqual(['⌘F=openSearch', '⌘K=openLinkInput'])
  })

  it('不用 ⇧⌥＋字母（會擋 macOS 打特殊字元），全域快捷鍵一律 ⌃⌥', () => {
    const appKeys = [...APP_COMMANDS.map(item => item.keys), ...defaultEditorShortcuts.filter(item => item.value).map(item => fromEditorShortcut(item.value))]
    expect(appKeys.filter(keys => /^Alt\+Shift\+[A-Z]$/.test(keys))).toEqual([])
    for (const shortcut of DEFAULT_GLOBAL_SHORTCUTS) expect(fromGlobalShortcut(shortcut.value)).toMatch(/^Ctrl\+Alt\+[A-Z]$/)
  })
})

describe('鍵位格式', () => {
  it('顯示、accelerator 與事件比對', () => {
    expect(formatKeys('Mod+Shift+N')).toBe('⇧⌘N')
    expect(formatKeys('Ctrl+Mod+[')).toBe('⌃⌘[')
    expect(formatKeys('Ctrl+Tab')).toBe('⌃⇥')
    expect(toAccelerator('Mod+Shift+N')).toBe('CmdOrCtrl+Shift+N')
    expect(toAccelerator('Mod+\\')).toBe('CmdOrCtrl+Backslash')
    expect(toAccelerator('Mod+/')).toBe('CmdOrCtrl+Slash')
    expect(toAccelerator('Mod+,')).toBe('CmdOrCtrl+Comma')
    expect(eventMatchesKeys(key('Digit2', '2', { metaKey: true }), 'Mod+2')).toBe(true)
    expect(eventMatchesKeys(key('Digit2', '2', { ctrlKey: true }), 'Mod+2')).toBe(true)
    expect(eventMatchesKeys(key('Digit2', '@', { metaKey: true, shiftKey: true }), 'Mod+2')).toBe(false)
    // 注音輸入法下 key 不是英文字母，靠實體鍵位
    expect(eventMatchesKeys(key('KeyN', 'ㄙ', { metaKey: true, shiftKey: true }), 'Mod+Shift+N')).toBe(true)
    expect(eventMatchesKeys(key('BracketLeft', '[', { metaKey: true, ctrlKey: true }), 'Ctrl+Mod+[')).toBe(true)
    expect(eventMatchesKeys(key('BracketLeft', '[', { metaKey: true }), 'Ctrl+Mod+[')).toBe(false)
    expect(eventMatchesKeys(key('BracketLeft', '[', { metaKey: true, ctrlKey: true }), 'Mod+[')).toBe(false)
  })

  it('全域與編輯器設定的寫法換成清單寫法', () => {
    expect(fromGlobalShortcut('CommandOrControl+Shift+S')).toBe('Shift+Mod+S')
    expect(fromGlobalShortcut('Control+Alt+A')).toBe('Ctrl+Alt+A')
    expect(fromEditorShortcut('Shift+Alt+t')).toBe('Alt+Shift+T')
    expect(fromEditorShortcut('')).toBe('')
  })
})

describe('findAppCommand', () => {
  it('⌘1～⌘7 依側欄順序切頁，⌘0 切全頁畫面', () => {
    const ids = ['1', '2', '3', '4', '5', '6', '7', '0'].map(digit => findAppCommand(key(`Digit${digit}`, digit, { metaKey: true }), { editorHasSelection: false })?.id)
    expect(ids).toEqual(['goOverview', 'goWorkbench', 'goCalendar', 'goJournal', 'goTodos', 'goKnowledge', 'goAllNotes', 'toggleWorkspace'])
  })

  it('⌘K：編輯器裡有選取時讓給插入連結，沒選取時開指令面板；⌘⇧P 任何時候都開', () => {
    expect(findAppCommand(key('KeyK', 'k', { metaKey: true }), { editorHasSelection: false })?.id).toBe('openPalette')
    expect(findAppCommand(key('KeyK', 'k', { metaKey: true }), { editorHasSelection: true })).toBeNull()
    expect(findAppCommand(key('KeyP', 'p', { metaKey: true, shiftKey: true }), { editorHasSelection: true })?.id).toBe('openPaletteAnywhere')
  })

  it('專注模式由編輯器自己處理，這裡不攔；輸入法組字、長按重複也不攔', () => {
    expect(findAppCommand(key('KeyD', 'd', { metaKey: true, shiftKey: true }), { editorHasSelection: false })).toBeNull()
    expect(findAppCommand({ ...key('KeyN', 'n', { metaKey: true }), isComposing: true }, { editorHasSelection: false })).toBeNull()
    expect(findAppCommand({ ...key('KeyN', 'n', { metaKey: true }), repeat: true }, { editorHasSelection: false })).toBeNull()
  })
})

describe('選單與 ⌘K 的鍵位和清單一致', () => {
  it('原生選單項目的 accelerator 都由清單產生', () => {
    const spec = buildMenuSpec(id => id)
    expect(spec.length).toBeGreaterThan(10)
    for (const item of spec) {
      const command = APP_COMMANDS.find(entry => `app-command:${entry.id}` === item.id)!
      expect(item.accelerator).toBe(toAccelerator(command.keys))
      expect(item.menu).toBe(command.menu)
    }
    expect(spec.find(item => item.id === 'app-command:openShortcuts')).toMatchObject({ menu: 'help', accelerator: 'CmdOrCtrl+Slash' })
    expect(spec.some(item => item.id === 'app-command:openPaletteAnywhere')).toBe(false)
  })

  it('⌘K 面板顯示的鍵位來自清單', () => {
    expect(paletteShortcut('home')).toBe('⌘1')
    expect(paletteShortcut('ask')).toBe('⇧⌘A')
    expect(paletteShortcut('newNote')).toBe('⌘N')
    expect(paletteShortcut('addSource')).toBe('⇧⌘N')
    expect(paletteShortcut('shortcuts')).toBe('⌘/')
    expect(paletteShortcut('theme')).toBeUndefined()
  })

  it('三個語系都有每個指令的標題與面板文案', () => {
    for (const messages of [en, zh, zhTW] as unknown as Array<{ appCommands: { titles: Record<string, string> }, anywhere: { commands: Record<string, { title: string }> } }>) {
      for (const command of APP_COMMANDS) {
        expect(messages.appCommands.titles[command.id], command.id).toBeTruthy()
        if (command.paletteId) expect(messages.anywhere.commands[command.paletteId]?.title, command.paletteId).toBeTruthy()
      }
    }
  })
})

describe('舊預設值遷移', () => {
  it('全域快捷鍵：存的值等於舊預設就換成新預設，自訂過的保留', () => {
    const { shortcuts, migrated } = migrateGlobalShortcuts([
      { key: 'openWindow', value: 'CommandOrControl+Shift+W' },
      { key: 'screenshotRecord', value: 'CommandOrControl+Alt+P' },
    ])
    expect(migrated).toBe(true)
    expect(shortcuts).toEqual([
      { key: 'openWindow', value: 'Control+Alt+A' },
      { key: 'screenshotRecord', value: 'CommandOrControl+Alt+P' },
      { key: 'quickRecordText', value: 'Control+Alt+N' },
    ])
    expect(migrateGlobalShortcuts([{ key: 'openWindow', value: 'Control+Alt+A' }]).migrated).toBe(false)
  })

  it('編輯器鍵位：書背與「/」選單的舊預設換成新預設，自訂過的保留', () => {
    const merged = mergeEditorShortcuts([
      { id: 'pullNextPane', value: 'Mod+Alt+[' },
      { id: 'newBookSpinePane', value: 'Mod+Alt+9' },
      { id: 'openSlashCommand', value: 'Mod+/' },
    ])
    expect(merged.find(item => item.id === 'pullNextPane')?.value).toBe('Ctrl+Mod+[')
    expect(merged.find(item => item.id === 'newBookSpinePane')?.value).toBe('Mod+Alt+9')
    expect(merged.find(item => item.id === 'openSlashCommand')?.value).toBe('')
  })
})
