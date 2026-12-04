// Fork（almanac ALMNC-122.6）：V3 的單一指令清單。每個 App 指令只在這裡定義一次（id、標題、鍵位、分組、選單位置）；
// 鍵盤處理（app-command-service.tsx）、⌘K 面板顯示的鍵位、macOS 原生選單、⌘/ 快捷鍵一覽都由這份清單產生。
// 鍵位表 2026-12-04 經 Scott 確認（~/Documents/-Inbox/2026-12-04_proposal_almanac-keymap.md）。
// 純資料與純函式，不 import store，方便單元測試；指令實際做什麼在 run-app-command.ts。

/** 鍵位寫法：Mod（macOS ⌘、其他平台 Ctrl）、Ctrl（實體 Control）、Alt、Shift，最後是一個鍵，例如 'Mod+Shift+N'。 */
export type CommandKeys = string

export type AppCommandId =
  | 'goOverview' | 'goWorkbench' | 'goCalendar' | 'goJournal' | 'goTodos' | 'goKnowledge' | 'goAllNotes'
  | 'toggleWorkspace' | 'toggleLeftSidebar'
  | 'openPalette' | 'openPaletteAnywhere' | 'openShortcuts' | 'openChat' | 'focusMode' | 'openSettings'
  | 'newNote' | 'addSource'

/** 原生選單的位置：almanac（App 選單）、檔案、顯示、說明。 */
export type AppMenu = 'app' | 'file' | 'view' | 'help'

/** 快捷鍵一覽的分組，順序就是一覽裡的順序。 */
export const SHORTCUT_GROUPS = ['global', 'navigate', 'command', 'bookSpine', 'workbench', 'editor'] as const
export type ShortcutGroup = typeof SHORTCUT_GROUPS[number]

export interface AppCommand {
  id: AppCommandId
  keys: CommandKeys
  group: Extract<ShortcutGroup, 'navigate' | 'command'>
  /** 放進哪個原生選單；沒有就不進選單（例如 ⌘⇧P 是 ⌘K 的備用鍵）。 */
  menu?: AppMenu
  /** 在選單裡和上一項之間加分隔線。 */
  menuSeparatorBefore?: boolean
  /** ⌘K 面板裡的指令 id（anywhere.commands.<id>）；沒有就不進面板。 */
  paletteId?: string
  /**
   * 焦點在筆記編輯器裡、而且有選取文字時讓給編輯器（⌘K 插入連結）。
   * 編輯器裡沒選取時照常執行。
   */
  yieldsToEditorSelection?: boolean
  /** 鍵盤由原本的模組處理（例如專注模式在編輯器裡），清單只提供鍵位、選單與一覽。 */
  handledElsewhere?: boolean
}

export const APP_COMMANDS: readonly AppCommand[] = [
  // 導覽：照側欄順序
  { id: 'goOverview', keys: 'Mod+1', group: 'navigate', menu: 'view', paletteId: 'home' },
  { id: 'goWorkbench', keys: 'Mod+2', group: 'navigate', menu: 'view', paletteId: 'workbench' },
  { id: 'goCalendar', keys: 'Mod+3', group: 'navigate', menu: 'view', paletteId: 'calendar' },
  { id: 'goJournal', keys: 'Mod+4', group: 'navigate', menu: 'view', paletteId: 'journal' },
  { id: 'goTodos', keys: 'Mod+5', group: 'navigate', menu: 'view', paletteId: 'todos' },
  { id: 'goKnowledge', keys: 'Mod+6', group: 'navigate', menu: 'view', paletteId: 'knowledge' },
  { id: 'goAllNotes', keys: 'Mod+7', group: 'navigate', menu: 'view', paletteId: 'allNotes' },
  { id: 'toggleWorkspace', keys: 'Mod+0', group: 'navigate', menu: 'view', menuSeparatorBefore: true },
  { id: 'toggleLeftSidebar', keys: 'Mod+\\', group: 'navigate', menu: 'view', paletteId: 'leftSidebar' },
  // 指令與建立
  { id: 'openPalette', keys: 'Mod+K', group: 'command', menu: 'view', menuSeparatorBefore: true, yieldsToEditorSelection: true },
  { id: 'openPaletteAnywhere', keys: 'Mod+Shift+P', group: 'command' },
  { id: 'focusMode', keys: 'Mod+Shift+D', group: 'command', menu: 'view', paletteId: 'focusMode', handledElsewhere: true },
  { id: 'openChat', keys: 'Mod+Shift+A', group: 'command', paletteId: 'ask' },
  { id: 'newNote', keys: 'Mod+N', group: 'command', menu: 'file', paletteId: 'newNote' },
  { id: 'addSource', keys: 'Mod+Shift+N', group: 'command', menu: 'file', paletteId: 'addSource' },
  { id: 'openSettings', keys: 'Mod+,', group: 'command', menu: 'app', paletteId: 'settings' },
  { id: 'openShortcuts', keys: 'Mod+/', group: 'command', menu: 'help', paletteId: 'shortcuts' },
]

/**
 * 由別的模組處理、只列進快捷鍵一覽的鍵位（不進選單，避免原生選單搶走按鍵）。
 * 書背、全域、編輯器的鍵位可在設定頁自訂，一覽直接讀那些設定，不列在這裡。
 */
export interface ListedShortcut {
  id: string
  keys: CommandKeys
  group: ShortcutGroup
}

export const LISTED_SHORTCUTS: readonly ListedShortcut[] = [
  { id: 'back', keys: 'Mod+[', group: 'navigate' },
  { id: 'forward', keys: 'Mod+]', group: 'navigate' },
  { id: 'previousDay', keys: 'Mod+Alt+[', group: 'navigate' },
  { id: 'nextDay', keys: 'Mod+Alt+]', group: 'navigate' },
  { id: 'switchDocument', keys: 'Ctrl+Tab', group: 'navigate' },
  { id: 'search', keys: 'Mod+F', group: 'command' },
  { id: 'closeTab', keys: 'Mod+W', group: 'command' },
]

/** 工作台單鍵（設定開啟時）：只在一覽裡列出說明，鍵位本身由工作台頁處理。 */
export const WORKBENCH_KEYS: readonly { id: string, keys: string }[] = [
  { id: 'move', keys: '↑ ↓ / J K' },
  { id: 'expand', keys: 'Enter / Space' },
  { id: 'undo', keys: 'Z' },
  { id: 'putAside', keys: 'S' },
  { id: 'choose', keys: '1–9' },
  { id: 'cardActions', keys: 'A D X C T P R' },
  { id: 'sourceActions', keys: 'E A X R' },
  // Fork（almanac ALMNC-122.11）：段落焦點模式（焦點在展開提案的某一段上）才生效；鍵位是提議值，等 Scott 在 UAT 確認。
  { id: 'hunkMove', keys: 'J K' },
  { id: 'hunkAccept', keys: 'A' },
  { id: 'hunkSkip', keys: 'S' },
  { id: 'hunkRevert', keys: 'R' },
  { id: 'addSource', keys: 'N' },
  { id: 'newThread', keys: 'T' },
]

const MODIFIER_ORDER = ['Ctrl', 'Alt', 'Shift', 'Mod'] as const
type Modifier = typeof MODIFIER_ORDER[number]

export interface ParsedKeys {
  modifiers: ReadonlySet<Modifier>
  key: string
}

export function parseKeys(keys: CommandKeys): ParsedKeys {
  const parts = keys.split('+')
  // 最後一段是鍵；'Mod++' 這種寫法不支援，清單裡也沒有
  const key = parts.pop() ?? ''
  const modifiers = new Set<Modifier>()
  for (const part of parts) {
    if ((MODIFIER_ORDER as readonly string[]).includes(part)) modifiers.add(part as Modifier)
    else throw new Error(`未知的修飾鍵：${part}（${keys}）`)
  }
  return { modifiers, key }
}

/** 鍵 → KeyboardEvent.code（實體鍵位）。注音等輸入法下 event.key 不可靠，比對以 code 為主。 */
const KEY_CODES: Record<string, string> = {
  '[': 'BracketLeft', ']': 'BracketRight', '/': 'Slash', ',': 'Comma', '\\': 'Backslash', Tab: 'Tab',
}

export function keyCode(key: string): string {
  if (/^[A-Z]$/.test(key)) return `Key${key}`
  if (/^[0-9]$/.test(key)) return `Digit${key}`
  return KEY_CODES[key] ?? key
}

type KeyEventLike = Pick<KeyboardEvent, 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'key' | 'code'>

/**
 * 事件是不是這組鍵位。Mod 接受 ⌘ 或 Ctrl（瀏覽器測試與非 macOS 用 Ctrl）；
 * 寫了 Ctrl+Mod 時要同時按 ⌃ 與 ⌘。Shift、Alt 必須完全一致。
 */
export function eventMatchesKeys(event: KeyEventLike, keys: CommandKeys): boolean {
  const { modifiers, key } = parseKeys(keys)
  if (event.shiftKey !== modifiers.has('Shift') || event.altKey !== modifiers.has('Alt')) return false
  const wantsMod = modifiers.has('Mod')
  const wantsCtrl = modifiers.has('Ctrl')
  if (wantsMod && wantsCtrl) {
    if (!(event.metaKey && event.ctrlKey)) return false
  } else if (wantsMod) {
    if (!(event.metaKey || event.ctrlKey) || (event.metaKey && event.ctrlKey)) return false
  } else if (wantsCtrl) {
    if (!event.ctrlKey || event.metaKey) return false
  } else if (event.metaKey || event.ctrlKey) {
    return false
  }
  if (event.code === keyCode(key)) return true
  return event.key.length === 1 && event.key.toUpperCase() === key.toUpperCase()
}

const MAC_SYMBOLS: Record<Modifier, string> = { Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Mod: '⌘' }

/** 顯示用：'Mod+Shift+N' → '⇧⌘N'（macOS 選單慣例順序 ⌃⌥⇧⌘，和原生選單顯示一致）。 */
export function formatKeys(keys: CommandKeys): string {
  const { modifiers, key } = parseKeys(keys)
  const symbols = MODIFIER_ORDER.filter(modifier => modifiers.has(modifier)).map(modifier => MAC_SYMBOLS[modifier]).join('')
  return `${symbols}${key === 'Tab' ? '⇥' : key}`
}

const ACCELERATOR_MODIFIERS: Record<Modifier, string> = { Ctrl: 'Control', Alt: 'Alt', Shift: 'Shift', Mod: 'CmdOrCtrl' }
const ACCELERATOR_KEYS: Record<string, string> = { '[': 'BracketLeft', ']': 'BracketRight', '/': 'Slash', ',': 'Comma', '\\': 'Backslash' }

/** Tauri 原生選單的 accelerator：'Mod+Shift+N' → 'CmdOrCtrl+Shift+N'。 */
export function toAccelerator(keys: CommandKeys): string {
  const { modifiers, key } = parseKeys(keys)
  const parts = (['Mod', 'Ctrl', 'Alt', 'Shift'] as const).filter(modifier => modifiers.has(modifier)).map(modifier => ACCELERATOR_MODIFIERS[modifier])
  return [...parts, ACCELERATOR_KEYS[key] ?? key].join('+')
}

/** 全域快捷鍵設定的寫法（'CommandOrControl+Shift+S'、'Control+Alt+S'）換成清單寫法，給一覽顯示。 */
export function fromGlobalShortcut(value: string): CommandKeys {
  const map: Record<string, Modifier> = {
    CommandOrControl: 'Mod', CmdOrCtrl: 'Mod', Command: 'Mod', Cmd: 'Mod', Super: 'Mod', Meta: 'Mod',
    Control: 'Ctrl', Ctrl: 'Ctrl', Alt: 'Alt', Option: 'Alt', Shift: 'Shift',
  }
  const parts = value.split('+').filter(Boolean)
  const key = parts.pop() ?? ''
  const modifiers = parts.map(part => map[part]).filter((part): part is Modifier => Boolean(part))
  return [...MODIFIER_ORDER.filter(modifier => modifiers.includes(modifier)), key.replace(/^Key/, '').replace(/^Digit/, '')].join('+')
}

/** 編輯器鍵位設定的寫法（'Mod+Alt+['、'Shift+Alt+T'）換成清單寫法。兩邊寫法相同，只統一修飾鍵順序。 */
export function fromEditorShortcut(value: string): CommandKeys {
  if (!value) return ''
  const parts = value.split('+')
  const key = parts.pop() ?? ''
  const modifiers = parts.map(part => (part === 'Meta' ? 'Mod' : part)) as Modifier[]
  return [...MODIFIER_ORDER.filter(modifier => modifiers.includes(modifier)), key.length === 1 ? key.toUpperCase() : key].join('+')
}

/** 依事件找出要執行的指令（沒有就回 null）。editorHasSelection：焦點在編輯器而且有選取文字。 */
export function findAppCommand(event: KeyEventLike & { isComposing?: boolean, repeat?: boolean }, context: { editorHasSelection: boolean }): AppCommand | null {
  if (event.isComposing || event.repeat) return null
  const command = APP_COMMANDS.find(item => !item.handledElsewhere && eventMatchesKeys(event, item.keys))
  if (!command) return null
  if (command.yieldsToEditorSelection && context.editorHasSelection) return null
  return command
}

export function getAppCommand(id: AppCommandId): AppCommand {
  const command = APP_COMMANDS.find(item => item.id === id)
  if (!command) throw new Error(`沒有這個指令：${id}`)
  return command
}

/** ⌘K 面板指令 id → 清單裡的鍵位（顯示用）。 */
export function paletteShortcut(paletteId: string): string | undefined {
  const command = APP_COMMANDS.find(item => item.paletteId === paletteId)
  return command ? formatKeys(command.keys) : undefined
}

export interface MenuItemSpec {
  id: string
  label: string
  accelerator: string
  menu: AppMenu
  separatorBefore: boolean
}

/** 原生選單項目（給 Rust 的 set_app_menu）。menu 事件的 id 是 `app-command:<指令 id>`。 */
export function buildMenuSpec(title: (id: AppCommandId) => string): MenuItemSpec[] {
  return APP_COMMANDS.filter(command => command.menu).map(command => ({
    id: `app-command:${command.id}`,
    label: title(command.id),
    accelerator: toAccelerator(command.keys),
    menu: command.menu!,
    separatorBefore: command.menuSeparatorBefore === true,
  }))
}
