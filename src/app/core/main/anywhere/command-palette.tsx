'use client'

// Fork（almanac ALMNC-9）：⌘K 命令面板。同一個輸入框搜尋筆記與指令（含外掛命令）。
// 外觀沿用 ui/command.tsx 在 v3 下的 Dialog 樣式（560px、距頂 16vh、輸入列 48px、清單 320px）；
// 搜尋合併與排序在 src/lib/anywhere/palette-search.ts（純函式、有單元測試），這裡只負責取資料與執行。
// Fork（almanac ALMNC-93）：加「新增畫布」指令與「開啟畫布：<名稱>」（空查詢列最近 3 張），不經過整理頁就能開畫布。
// Fork（almanac ALMNC-122.7）：V3 有查詢時多「待審提案」分組（選了跳到工作台那張提案）、最後一列「交給夥伴」
// （Tab／⇧Tab 換夥伴，選擇記在面板狀態）、「>」開頭只列指令、選中的提案與筆記行內展開摘要（不另開預覽窗）。
// Fork（almanac ALMNC-111.1）：「搜尋內文」模式（palette-fulltext.tsx）。有查詢時最後一組是「在內文中搜尋「…」」，
// 選了切到內文結果（標題＋命中片段，關鍵字高亮），選結果打開筆記並捲到命中處；空輸入框按 ⌫ 回到一般模式。
// 「聚焦側欄搜尋」在 V3 改成直接進這個模式（外掛與 ⌘F 的請求由 search-bridge.ts 轉過來）。
// Fork（almanac ALMNC-111.3）：V3 加「查看背景任務」（任務抽屜）與「重新掃描筆記庫索引」（maintenance-commands.ts）。
// Fork（almanac ALMNC-111.6）：V3 加「新增瀏覽器分頁」（browser-tab-request.ts，editor-layout 開在作用中群組）。
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useTheme } from 'next-themes'
import { toast } from 'sonner'
import {
  FileText, FolderInput, Inbox, House, MessageSquarePlus, MessageCircleQuestion, Moon, PanelLeft, PanelRight, Search, Settings, Shapes, Undo2, TabletSmartphone, BookmarkPlus, Focus,
  ArrowLeftToLine, ArrowRightToLine, Columns2, SquareX, BookOpen, Library, FlaskConical,
  ClipboardCheck, CalendarDays, NotebookPen, ListTodo, Files, FilePlus, ArrowDownToLine, Keyboard, ClipboardList, Send,
  ListRestart, RefreshCw, Globe2, X,
} from 'lucide-react'
import { APP_COMMANDS, paletteShortcut } from '@/lib/commands/app-commands'
import { runAppCommand } from '@/lib/commands/run-app-command'
import {
  Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut,
} from '@/components/ui/command'
import { ShortcutKbd } from '@/components/fork/shortcut-kbd'
import { getPluginIcon } from '@/components/plugins/plugin-icon'
import {
  executePluginUserCommand, getPluginCommands, subscribePluginCommands, type RegisteredPluginCommand,
} from '@/lib/plugins/command-registry'
import {
  buildPaletteSections, canHandOff, cyclePartner, looksLikeRequest, paletteFolderLabel, handOffText, notePreviewLines, noteTitleParts, pickPartner, type PaletteCommandGroup, type PaletteItem, type PaletteSection,
} from '@/lib/anywhere/palette-search'
import { agentDisplayName } from '@/lib/agents/display'
import { readNote } from '@/lib/daily/note-io'
import type { WorkbenchCard } from '@/lib/workbench/cards'
import { PaletteProposalFeed, handOffToPartner, openProposalCard, usePalettePartners } from './palette-proposals'
import {
  FULLTEXT_ENTER_VALUE, FULLTEXT_EXIT_VALUE, FULLTEXT_PREFIX, FULLTEXT_RELATED_PREFIX, PaletteFulltextEntry, PaletteFulltextEntryItem, PaletteFulltextGroups, usePaletteFulltext,
} from './palette-fulltext'
import type { FulltextHit } from '@/lib/anywhere/fulltext-search'
// Fork（almanac ALMNC-122.12）：⌘↩ 在新視窗打開選中的筆記或提案。
import { canOpenInEditorWindow, openEditorWindow } from '@/lib/editor-windows'
import { canOpenProposalWindow, openProposalWindow } from '@/lib/content-windows'
import { useAnywhereStore } from '@/lib/anywhere/store'
import { openV3Page } from '@/lib/sidebar-v3/open-page'
import useVaultIndexStore from '@/stores/vault-index'
import useDailySettingsStore from '@/stores/daily-settings'
import useArticleStore from '@/stores/article'
import useCanvasStore from '@/stores/canvas'
import useChatStore from '@/stores/chat'
import useCollectStore from '@/stores/collect'
import useHomeStore from '@/stores/home'
import useInboxStore from '@/stores/inbox'
import { useSidebarStore } from '@/stores/sidebar'
import { useSettingsDialogStore } from '@/stores/settings-dialog'
import { isPinned } from '@/lib/eink/pins'
import useEinkStore from '@/stores/eink'
import { useEditorFocusStore } from '@/stores/editor-focus'
import { toggleEinkPin } from '@/components/fork/eink-pin'
import { isRecordTabPath } from '../mark/mark-record-tab'
import { isCanvasTabPath } from '../canvas/canvas-tab'
import { createAndOpenCanvas, openCanvas } from '../canvas/open-canvas'
import useEditorShortcutStore from '@/stores/editor-shortcut'
import { BOOK_SPINE_COMMANDS, runBookSpineCommand, type BookSpineCommand } from '@/stores/book-spine'
import { formatShortcutForDisplay } from '@/lib/editor-shortcut-utils'
import { openBackgroundTasks, rescanVaultIndex } from './maintenance-commands'
import { requestNewBrowserTab } from '../editor/browser-tab-request'

import useSettingStore from '@/stores/setting'
import { useLivePagesSupported } from '@/lib/live-pages/availability'

const LivePagesDialog = dynamic(() => import('../live-pages/live-pages-dialog'), { ssr: false })

type CoreCommandId = 'ask' | 'newChat' | 'home' | 'collect' | 'inbox' | 'searchSidebar' | 'leftSidebar' | 'rightSidebar' | 'theme' | 'settings' | 'scanTopics'
  | 'organize' | 'einkPin' | 'einkUnpin' | 'readLater' | 'focusMode' | 'newCanvas' | 'livePages' | BookSpineCommand
  | V3CommandId
  | MaintenanceCommandId
  | 'newBrowserTab'

// Fork（almanac ALMNC-111.3）：V3 的維護指令（classic 首頁任務卡、今日頁「重新掃描」的替代入口）。
type MaintenanceCommandId = 'backgroundTasks' | 'rescanIndex'
const MAINTENANCE_COMMANDS: readonly MaintenanceCommandId[] = ['backgroundTasks', 'rescanIndex']
// Fork（almanac ALMNC-122.6）：指令清單（app-commands.ts）裡有 paletteId 的指令，執行交給 runAppCommand。
type V3CommandId = 'workbench' | 'calendar' | 'journal' | 'todos' | 'knowledge' | 'allNotes' | 'newNote' | 'addSource' | 'shortcuts'
const V3_PALETTE_COMMANDS = APP_COMMANDS.filter(command => command.paletteId).map(command => ({ paletteId: command.paletteId!, id: command.id }))
const V3_ONLY_PALETTE_IDS: readonly V3CommandId[] = ['workbench', 'calendar', 'journal', 'todos', 'knowledge', 'allNotes', 'newNote', 'addSource', 'shortcuts']
const isV3CommandId = (id: string): id is V3CommandId => (V3_ONLY_PALETTE_IDS as readonly string[]).includes(id)

const CORE_COMMAND_ICONS: Record<CoreCommandId, typeof Search> = {
  ask: MessageCircleQuestion,
  newChat: MessageSquarePlus,
  home: House,
  collect: FolderInput,
  organize: Library,
  scanTopics: Library,
  inbox: Inbox,
  searchSidebar: Search,
  leftSidebar: PanelLeft,
  rightSidebar: PanelRight,
  theme: Moon,
  settings: Settings,
  einkPin: TabletSmartphone,
  einkUnpin: TabletSmartphone,
  readLater: BookmarkPlus,
  focusMode: Focus,
  newCanvas: Shapes,
  livePages: FlaskConical,
  // Fork（almanac ALMNC-101）：V3 滑動書背窗格
  pullNextPane: ArrowLeftToLine,
  pushActivePane: ArrowRightToLine,
  newBookSpinePane: Columns2,
  closeBookSpinePane: SquareX,
  toggleBookSpinePanes: BookOpen,
  workbench: ClipboardCheck,
  calendar: CalendarDays,
  journal: NotebookPen,
  todos: ListTodo,
  knowledge: Library,
  allNotes: Files,
  newNote: FilePlus,
  addSource: ArrowDownToLine,
  shortcuts: Keyboard,
  backgroundTasks: ListRestart,
  rescanIndex: RefreshCw,
  newBrowserTab: Globe2,
}
// Fork（almanac 命令面板評審）：空查詢只列 V3 主頁，照 ⌘1–7 排；其他指令要搜尋或用「>」
const HOME_COMMANDS: readonly CoreCommandId[] = ['home', 'workbench', 'calendar', 'journal', 'todos', 'knowledge', 'allNotes']
/** 「>」模式的指令分類 */
const COMMAND_GROUP: Record<CoreCommandId, PaletteCommandGroup> = {
  home: 'navigate', workbench: 'navigate', calendar: 'navigate', journal: 'navigate', todos: 'navigate', knowledge: 'navigate',
  allNotes: 'navigate', organize: 'navigate', collect: 'navigate', inbox: 'navigate',
  newNote: 'create', addSource: 'create', newCanvas: 'create', newBrowserTab: 'create', newBookSpinePane: 'create',
  ask: 'ai', newChat: 'ai', scanTopics: 'ai',
  leftSidebar: 'view', rightSidebar: 'view', theme: 'view', focusMode: 'view', toggleBookSpinePanes: 'view',
  pullNextPane: 'view', pushActivePane: 'view', closeBookSpinePane: 'view', einkPin: 'view', einkUnpin: 'view',
  settings: 'tools', shortcuts: 'tools', readLater: 'tools', searchSidebar: 'tools', backgroundTasks: 'tools', rescanIndex: 'tools',
  livePages: 'tools',
}
/** Fork（almanac 命令面板評審）：同樣相符時排前面的常用指令 */
const COMMAND_BOOST: Partial<Record<CoreCommandId, number>> = { newNote: 2, addSource: 1 }
const CORE_COMMAND_ORDER: CoreCommandId[] = ['ask', 'newChat', 'home', 'collect', 'inbox', 'searchSidebar', 'leftSidebar', 'rightSidebar', 'theme', 'settings', 'newCanvas']
const SHORTCUT_SYMBOLS: Record<string, string> = { Mod: '⌘', Shift: '⇧', Alt: '⌥', Ctrl: '⌃', Meta: '⌘' }
/** 快捷鍵設定的值（Mod+Alt+[）換成面板顯示的符號（⌘⌥[）。 */
function shortcutSymbols(value: string) {
  return formatShortcutForDisplay(value).map(part => SHORTCUT_SYMBOLS[part] ?? part).join('')
}
const isBookSpineCommand = (id: string): id is BookSpineCommand => (BOOK_SPINE_COMMANDS as readonly string[]).includes(id)
const CORE_PREFIX = 'core:'
const PLUGIN_PREFIX = 'plugin:'
const NOTE_PREFIX = 'note:'
const CANVAS_PREFIX = 'canvas:'
const PROPOSAL_PREFIX = 'proposal:'
/** 最後一列「交給夥伴」的 cmdk value */
const HAND_OFF_VALUE = 'hand-off'
const PREVIEW_LINES = 3
/** 底部操作提示的 id（輸入框的 aria-describedby） */
const HINTS_ID = 'palette-hints'
/** ⌘↵ 能在新視窗打開的筆記路徑（筆記列、內文結果）；不是就回傳 null */
function windowNotePath(value: string): string | null {
  for (const prefix of [NOTE_PREFIX, FULLTEXT_PREFIX, FULLTEXT_RELATED_PREFIX]) {
    if (value.startsWith(prefix)) return value.slice(prefix.length)
  }
  return null
}
/** 會移動選取的按鍵（按了就不再自動跟著第一列） */
const NAVIGATION_KEYS = new Set(['ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'])

export function AnywhereCommandPalette() {
  const t = useTranslations('anywhere')
  const router = useRouter()
  const { resolvedTheme, setTheme } = useTheme()
  const open = useAnywhereStore(state => state.paletteOpen)
  const setOpen = useAnywhereStore(state => state.setPaletteOpen)
  const notes = useVaultIndexStore(state => state.notes)
  const dailyFolder = useDailySettingsStore(state => state.dailyFolder)
  const canvases = useCanvasStore(state => state.projects)
  const tCanvas = useTranslations('canvas')
  const [query, setQuery] = useState('')
  // Fork（almanac ALMNC-111.1）：面板模式與 openFulltextSearch 帶進來的字串
  const paletteMode = useAnywhereStore(state => state.paletteMode)
  const paletteSeedRequest = useAnywhereStore(state => state.paletteSeedRequest)
  const editorShortcuts = useEditorShortcutStore(state => state.shortcuts)
  const [pluginCommands, setPluginCommands] = useState<RegisteredPluginCommand[]>(() => getPluginCommands())
  // Fork（almanac ALMNC-45）：V3 才有的電子紙指令；目前開著的是檔案才能釘選
  const fulltext = paletteMode === 'fulltext'
  const livePagesSupported = useLivePagesSupported()
  const livePagesFlag = useSettingStore(state => state.almanacLivePagesV1)
  const workspacePath = useSettingStore(state => state.workspacePath)
  const livePagesEnabled = livePagesSupported && livePagesFlag === true
  const [livePagesOpen, setLivePagesOpen] = useState(false)
  useEffect(() => { setLivePagesOpen(false) }, [livePagesEnabled, workspacePath])
  const tEink = useTranslations('eink')
  const activeFilePath = useArticleStore(state => state.activeFilePath)
  const einkPinTarget = activeFilePath && !isRecordTabPath(activeFilePath) && !isCanvasTabPath(activeFilePath) ? activeFilePath : null
  const einkPinned = useEinkStore(state => Boolean(einkPinTarget) && isPinned(state.pins, einkPinTarget!))
  useEffect(() => { if (open) void useEinkStore.getState().init() }, [open])

  useEffect(() => subscribePluginCommands(() => setPluginCommands(getPluginCommands())), [])
  // 一般打開時 paletteSeed 是空字串；openFulltextSearch（面板已開著也算）帶入它的字串
  useEffect(() => { if (open) setQuery(useAnywhereStore.getState().paletteSeed) }, [open, paletteSeedRequest])
  // Fork（almanac ALMNC-122.7）：待審提案、夥伴、目前選中的列（行內展開用）、筆記前幾行的快取
  const tRoles = useTranslations('agents.roles')
  const [proposalCards, setProposalCards] = useState<WorkbenchCard[]>([])
  const partners = usePalettePartners(open)
  const [partnerId, setPartnerId] = useState<string | null>(null)
  const partner = pickPartner(partners, partnerId)
  const [active, setActive] = useState('')
  const [notePreviews, setNotePreviews] = useState<ReadonlyMap<string, string[]>>(new Map())
  useEffect(() => { if (!open) setProposalCards([]) }, [open])
  // 畫布清單平常由整理頁的畫布分頁載入；沒進過整理頁時，打開面板再讀一次（讀不到就維持空清單）。
  useEffect(() => {
    if (!open || useCanvasStore.getState().projects.length > 0) return
    void useCanvasStore.getState().loadProjects().catch(() => undefined)
  }, [open])

  const items = useMemo<PaletteItem[]>(() => {
    const coreIds: CoreCommandId[] = [...CORE_COMMAND_ORDER]
    if (einkPinTarget) coreIds.push(einkPinned ? 'einkUnpin' : 'einkPin')
    // Fork（almanac ALMNC-46）：開啟稍後讀清單（設定 > 電子紙）
    // Fork（almanac ALMNC-122.6）：V3 的頁面、新增筆記、新增資料源、快捷鍵一覽（來自指令清單）
    coreIds.push(...V3_ONLY_PALETTE_IDS)
    coreIds.push('readLater', 'organize', 'scanTopics')
    // Fork（almanac ALMNC-63）：開著 Markdown 筆記時才有專注模式（同 ⌘⇧D）
    if (activeFilePath?.toLowerCase().endsWith('.md')) coreIds.push('focusMode')
    // Fork（almanac ALMNC-101）：V3 滑動書背窗格的五個快捷動作
    coreIds.push(...BOOK_SPINE_COMMANDS)
    if (livePagesEnabled) coreIds.push('livePages')
    // Fork（almanac ALMNC-111.3）：背景任務清單、重新掃描筆記庫索引
    coreIds.push(...MAINTENANCE_COMMANDS)
    // Fork（almanac ALMNC-111.6）：開第一個瀏覽器分頁（原本只能從已開的瀏覽器分頁點連結開新的）
    coreIds.push('newBrowserTab')
    // Fork（almanac ALMNC-113.1）：V3 的首頁是「總覽」，同一個指令（⌘⇧H）改用總覽的名稱。
    // Fork（almanac ALMNC-111.1）：V3 沒有側欄搜尋框，「聚焦側欄搜尋」改叫「搜尋筆記內文」。
    const textKey = (id: CoreCommandId) => (id === 'home' ? 'overview' : id === 'searchSidebar' ? 'searchContent' : id)
    const core: PaletteItem[] = coreIds.map(id => ({
      id: `${CORE_PREFIX}${id}`,
      kind: 'command',
      title: t(`commands.${textKey(id)}.title`),
      keywords: t(`commands.${textKey(id)}.keywords`).split(/[,，]/).map(word => word.trim()).filter(Boolean),
      group: COMMAND_GROUP[id],
      boost: COMMAND_BOOST[id],
      homeRank: HOME_COMMANDS.includes(id) ? HOME_COMMANDS.indexOf(id) : undefined,
    }))
    const plugins: PaletteItem[] = pluginCommands.filter(command => !command.disabled).map(command => ({
      id: `${PLUGIN_PREFIX}${command.id}`,
      kind: 'plugin',
      title: command.title,
      subtitle: command.pluginName,
      keywords: [command.description ?? '', ...(command.keywords ?? [])].filter(Boolean),
    }))
    const noteItems: PaletteItem[] = []
    for (const note of notes.values()) {
      if (!note.path.toLowerCase().endsWith('.md')) continue
      const { title, folder } = noteTitleParts(note.path)
      noteItems.push({
        id: `${NOTE_PREFIX}${note.path}`,
        kind: 'note',
        title,
        subtitle: folder,
        keywords: [...note.aliases, ...note.tags],
        mtime: note.mtime,
      })
    }
    const canvasKeywords = t('palette.canvasKeywords').split(/[,，]/).map(word => word.trim()).filter(Boolean)
    const canvasItems: PaletteItem[] = canvases.filter(project => !project.deletedAt).map(project => ({
      id: `${CANVAS_PREFIX}${project.id}`,
      kind: 'canvas',
      title: t('palette.openCanvas', { title: project.title }),
      keywords: canvasKeywords,
      mtime: project.updatedAt,
    }))
    const proposalItems: PaletteItem[] = proposalCards.map(card => ({
      id: `${PROPOSAL_PREFIX}${card.key}`,
      kind: 'proposal',
      title: card.title,
      subtitle: card.by ?? card.path,
      keywords: [card.summary, card.path ?? '', card.by ?? ''].filter(Boolean),
      mtime: card.at,
      detail: card.summary,
    }))
    return [...core, ...plugins, ...proposalItems, ...canvasItems, ...noteItems]
  }, [notes, pluginCommands, canvases, t, einkPinTarget, einkPinned, activeFilePath, livePagesEnabled, proposalCards])

  // Fork（almanac 命令面板評審）：有查詢時「在內文中搜尋「…」」那一列就是內文搜尋的入口，不再重複列「搜尋筆記內文」指令
  const sections = useMemo(() => {
    if (fulltext) return []
    const pool = handOffText(query) ? items.filter(item => item.id !== `${CORE_PREFIX}searchSidebar`) : items
    return buildPaletteSections(pool, query)
  }, [fulltext, items, query])
  const fulltextEntry = !fulltext ? handOffText(query) : null
  const fulltextState = usePaletteFulltext(open && fulltext, query)
  const fulltextQuery = query.trim()
  // Fork（almanac 命令面板評審）：內文搜尋找不到時不是死路——提供回一般搜尋與交給夥伴
  const fulltextNoMatch = fulltext && Boolean(fulltextQuery) && !fulltextState.loading && fulltextState.searched === fulltextQuery
    && fulltextState.exact.length === 0 && fulltextState.related.length === 0
  // Fork（almanac 命令面板評審）：亂打的英數字（單一英數字詞）不提議交給夥伴
  const handOffQuery = handOffText(query)
  const handOff = partner && (!fulltext || fulltextNoMatch) && handOffQuery && canHandOff(handOffQuery) ? handOffQuery : null
  // Fork（almanac 命令面板評審）：一般模式標題都不符合時明說，下一步（內文搜尋、交給夥伴）放在同一組
  const titleNoMatch = !fulltext && Boolean(fulltextEntry) && sections.length === 0
  // Fork（almanac 命令面板評審）：標題都不符合又像一句話（請求）時，交給夥伴排第一列（仍要按兩次 Enter）
  const handOffFirst = titleNoMatch && Boolean(handOff) && looksLikeRequest(handOff!)
  // Fork（almanac 命令面板評審）：「交給夥伴」要按兩次 Enter（第一次只顯示要送出的內容），避免從第一列按 ↑ 繞過去誤送
  const [handOffArmed, setHandOffArmed] = useState(false)
  useEffect(() => { setHandOffArmed(false) }, [query, partnerId, open, paletteMode])
  useEffect(() => { if (active !== HAND_OFF_VALUE) setHandOffArmed(false) }, [active])

  /** 畫面上可選的列（cmdk value），由上到下 */
  const visibleValues = useMemo(() => {
    if (fulltext) {
      if (fulltextNoMatch) return [FULLTEXT_EXIT_VALUE, ...(handOff ? [HAND_OFF_VALUE] : [])]
      return [
        ...fulltextState.exact.map(hit => `${FULLTEXT_PREFIX}${hit.path}`),
        ...fulltextState.related.map(hit => `${FULLTEXT_RELATED_PREFIX}${hit.path}`),
      ]
    }
    if (handOffFirst) return [HAND_OFF_VALUE, FULLTEXT_ENTER_VALUE]
    return [
      ...sections.flatMap(section => section.items.map(item => item.id)),
      ...(fulltextEntry ? [FULLTEXT_ENTER_VALUE] : []),
      ...(handOff ? [HAND_OFF_VALUE] : []),
    ]
  }, [fulltext, fulltextNoMatch, handOff, handOffFirst, fulltextState.exact, fulltextState.related, sections, fulltextEntry])
  // Fork（almanac 命令面板評審）：查詢或模式一變就選第一列（最相符的）；結果晚到（索引、內文還在讀）時繼續跟著第一列，
  // 直到使用者自己用方向鍵或滑鼠移動選取。選中的列不在畫面上時也改選第一列，Enter 才有作用。
  const followFirst = useRef(true)
  useEffect(() => { followFirst.current = true }, [query, paletteMode, open])
  useEffect(() => {
    if (!open || visibleValues.length === 0) return
    if (followFirst.current ? active !== visibleValues[0] : !visibleValues.includes(active)) setActive(visibleValues[0])
  }, [open, visibleValues, active])

  // 選中筆記時讀前幾行（讀過的留著；讀不到就不展開）
  useEffect(() => {
    if (!open || !active.startsWith(NOTE_PREFIX)) return
    const path = active.slice(NOTE_PREFIX.length)
    if (notePreviews.has(path)) return
    let alive = true
    void readNote(path)
      .then(content => {
        if (!alive) return
        const lines = content ? notePreviewLines(content, noteTitleParts(path).title, PREVIEW_LINES) : []
        setNotePreviews(previous => new Map(previous).set(path, lines))
      })
      .catch(() => undefined)
    return () => { alive = false }
  }, [open, active, notePreviews])
  useEffect(() => { if (!open) setNotePreviews(new Map()) }, [open])
  const byId = useMemo(() => new Map(pluginCommands.map(command => [`${PLUGIN_PREFIX}${command.id}`, command])), [pluginCommands])

  const runCore = useCallback(async (id: CoreCommandId) => {
    const sidebar = useSidebarStore.getState()
    switch (id) {
      case 'ask': useAnywhereStore.getState().setChatOpen(true); break
      case 'newChat':
        await useChatStore.getState().startNewConversation()
        useAnywhereStore.getState().setChatOpen(true)
        break
      case 'home': useHomeStore.getState().show(); break
      case 'organize': openV3Page('organize'); break
      case 'scanTopics': void import('@/lib/moc/topic-discovery-runtime').then(module => module.runTopicScan()); break // Fork（almanac ALMNC-124）
      case 'collect': useCollectStore.getState().show(); break
      case 'inbox': useInboxStore.getState().show(); break
      case 'searchSidebar':
        useAnywhereStore.getState().openFulltextSearch()
        break
      case 'leftSidebar': await sidebar.toggleLeftSidebar(); break
      case 'rightSidebar': await sidebar.toggleRightSidebar(); break
      case 'theme': setTheme(resolvedTheme === 'dark' ? 'light' : 'dark'); break
      case 'settings': useSettingsDialogStore.getState().openSettings(); break
      case 'einkPin':
      case 'einkUnpin':
        if (einkPinTarget) await toggleEinkPin(einkPinTarget, { pinned: tEink('pinned'), unpinned: tEink('unpinned') })
        break
      case 'readLater': useSettingsDialogStore.getState().openSettings('eink'); break
      case 'focusMode': useEditorFocusStore.getState().toggleFocusMode(); break
      case 'newCanvas': await createAndOpenCanvas(tCanvas('templates.blank')); break
      case 'livePages': if (livePagesEnabled) setLivePagesOpen(true); break
      // Fork（almanac ALMNC-111.3）
      case 'backgroundTasks': openBackgroundTasks(); break
      case 'rescanIndex':
        await rescanVaultIndex({
          scanning: t('maintenance.rescan.scanning'),
          done: files => t('maintenance.rescan.done', { count: files }),
          failed: t('maintenance.rescan.failed'),
          unavailable: t('maintenance.rescan.unavailable'),
        })
        break
      // Fork（almanac ALMNC-111.6）
      case 'newBrowserTab':
        await sidebar.showCenterPanel()
        router.push('/core/main')
        if (!requestNewBrowserTab()) toast.error(t('commands.newBrowserTab.failed'))
        break
      default:
        if (isV3CommandId(id)) {
          const command = V3_PALETTE_COMMANDS.find(item => item.paletteId === id)
          if (command) await runAppCommand(command.id)
          break
        }
        if (isBookSpineCommand(id)) {
          await sidebar.showCenterPanel()
          router.push('/core/main')
          runBookSpineCommand(id)
        }
    }
  }, [resolvedTheme, setTheme, einkPinTarget, tEink, tCanvas, router, livePagesEnabled, t])

  // Fork（almanac ALMNC-111.1）：match 有值時（內文搜尋的結果）照 classic 側欄搜尋的做法捲到命中處並帶入關鍵字。
  const openNote = useCallback(async (path: string, match?: { index?: number, keyword: string }) => {
    const sidebar = useSidebarStore.getState()
    await sidebar.showCenterPanel()
    router.push('/core/main')
    const article = useArticleStore.getState()
    if (match) {
      const hasIndex = match.index !== undefined
      article.setMatchPosition(hasIndex ? match.index! : null)
      article.setPendingSearchKeyword(hasIndex ? match.keyword : '')
    }
    await article.setActiveFilePath(path, true, { tabOpenMode: 'preview' })
    if (useArticleStore.getState().activeFilePath === path) article.setPendingFileRevealPath(path)
  }, [router])

  const run = useCallback(async (item: PaletteItem) => {
    setOpen(false)
    try {
      if (item.id.startsWith(CORE_PREFIX)) await runCore(item.id.slice(CORE_PREFIX.length) as CoreCommandId)
      else if (item.id.startsWith(PLUGIN_PREFIX)) await executePluginUserCommand(item.id.slice(PLUGIN_PREFIX.length))
      else if (item.id.startsWith(CANVAS_PREFIX)) await openCanvas(item.id.slice(CANVAS_PREFIX.length))
      else if (item.id.startsWith(NOTE_PREFIX)) await openNote(item.id.slice(NOTE_PREFIX.length))
      else if (item.id.startsWith(PROPOSAL_PREFIX)) openProposalCard(item.id.slice(PROPOSAL_PREFIX.length))
    } catch (error) {
      toast.error(item.title, { description: error instanceof Error ? error.message : String(error) })
    }
  }, [openNote, runCore, setOpen])

  const openFulltextHit = useCallback(async (hit: FulltextHit, keyword: string) => {
    setOpen(false)
    try {
      await openNote(hit.path, { index: hit.matchIndex, keyword })
    } catch (error) {
      toast.error(hit.title, { description: error instanceof Error ? error.message : String(error) })
    }
  }, [openNote, setOpen])

  const partnerName = partner ? agentDisplayName(partner, tRoles) : ''
  // Fork（almanac 命令面板評審）：Tab 會換成誰，先寫出來
  const nextPartnerId = partners.length > 1 ? cyclePartner(partners, partner?.id ?? null, 1) : null
  const nextPartner = partners.find(entry => entry.id === nextPartnerId)
  const nextPartnerName = nextPartner ? agentDisplayName(nextPartner, tRoles) : ''
  const runHandOff = useCallback(async () => {
    if (!handOff || !partner) return
    setOpen(false)
    try {
      await handOffToPartner(partner.id, handOff)
      toast.success(t('palette.handOff.sent', { name: partnerName }), {
        action: { label: t('palette.handOff.openWorkbench'), onClick: () => openProposalCard() },
      })
    } catch (error) {
      toast.error(t('palette.handOff.failed', { name: partnerName }), { description: error instanceof Error ? error.message : String(error) })
    }
  }, [handOff, partner, partnerName, setOpen, t])

  /**
   * Fork（almanac ALMNC-122.12）：⌘↩（Windows／Linux 是 Ctrl+↩）在新視窗打開選中的筆記或提案；同一個目標已經開著就聚焦那個視窗。
   * 不能開新視窗的（不是文字檔的筆記、批次或研究提案、瀏覽器預覽）照一般的 ↩ 打開。回傳 false 表示選中的不是筆記或提案。
   */
  const openActiveInWindow = useCallback((value: string): boolean => {
    const notePath = windowNotePath(value)
    if (notePath) {
      const path = notePath
      const tab = { id: path, path, name: noteTitleParts(path).title, isFolder: false }
      setOpen(false)
      void (async () => {
        if (!canOpenInEditorWindow(tab) || !await openEditorWindow(tab)) await openNote(path)
      })().catch(error => toast.error(tab.name, { description: error instanceof Error ? error.message : String(error) }))
      return true
    }
    if (value.startsWith(PROPOSAL_PREFIX)) {
      const key = value.slice(PROPOSAL_PREFIX.length)
      const card = proposalCards.find(entry => entry.key === key)
      setOpen(false)
      void (async () => {
        if (!card || !canOpenProposalWindow(card) || await openProposalWindow(card, '') === 'unavailable') openProposalCard(key)
      })().catch(error => toast.error(card?.title ?? key, { description: error instanceof Error ? error.message : String(error) }))
      return true
    }
    return false
  }, [openNote, proposalCards, setOpen])

  // Tab／⇧Tab：有「交給夥伴」這一列時切換夥伴（不離開輸入框）
  const onPaletteKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    // Fork（almanac ALMNC-111.1）：搜尋內文模式下，輸入框空了再按 ⌫ 回到一般模式
    if (fulltext && event.key === 'Backspace' && !query && !event.nativeEvent.isComposing) {
      event.preventDefault()
      useAnywhereStore.getState().setPaletteMode('default')
      return
    }
    if (NAVIGATION_KEYS.has(event.key) || (event.ctrlKey && 'njpk'.includes(event.key))) followFirst.current = false
    // Fork（almanac 命令面板評審）：清單會繞圈，但第一列按 ↑ 不繞到最後的「交給夥伴」
    if (event.key === 'ArrowUp' && active === visibleValues[0] && visibleValues.at(-1) === HAND_OFF_VALUE) {
      event.preventDefault()
      return
    }
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
      // cmdk 看到 defaultPrevented 就不再當成一般的 ↩
      if (openActiveInWindow(active)) event.preventDefault()
      return
    }
    if (event.key !== 'Tab' || !handOff || partners.length < 2 || event.nativeEvent.isComposing) return
    event.preventDefault()
    setPartnerId(cyclePartner(partners, partner?.id ?? null, event.shiftKey ? -1 : 1))
  }, [handOff, partners, partner, active, openActiveInWindow, fulltext, query, visibleValues])

  // Fork（almanac 命令面板評審）：空查詢時筆記與畫布列的是最近開過的，標題講清楚
  const recentHeadings = !query.trim()
  const heading = ({ kind, group }: PaletteSection) => (group ? t(`palette.commandGroup.${group}`)
    : recentHeadings && kind === 'note' ? t('palette.group.recentNote')
      : recentHeadings && kind === 'canvas' ? t('palette.group.recentCanvas')
        : t(`palette.group.${kind}`))
  const placeholder = fulltext ? t('palette.fulltext.placeholder') : t('palette.placeholder')
  const fulltextEmpty = !fulltextQuery ? t('palette.fulltext.hint')
    : fulltextState.loading || fulltextState.searched !== fulltextQuery ? t('palette.fulltext.searching')
      : t('palette.fulltext.empty', { query: fulltextQuery })
  // Fork（almanac 命令面板評審）：螢幕報讀用的狀態（模式切換、內文結果數、交給夥伴待確認）
  const liveMessage = handOffArmed && partner ? t('palette.handOff.confirm', { name: partnerName })
    : titleNoMatch ? t('palette.noTitleMatch', { query: fulltextEntry! })
      : !fulltext ? ''
        : !fulltextQuery ? t('palette.live.fulltextMode')
          : fulltextNoMatch ? fulltextEmpty
            : fulltextState.searched === fulltextQuery && fulltextState.exact.length > 0 ? t('palette.fulltext.exact', { count: fulltextState.exact.length })
              : ''
  // Fork（almanac 命令面板評審）：底部提示依模式換內容
  // Fork（almanac 命令面板評審）：⌘↵ 只在選中能開新視窗的列（筆記、提案、內文結果）時提示
  const newWindowHint = windowNotePath(active) || active.startsWith(PROPOSAL_PREFIX) ? [{ key: '⌘↵', label: t('palette.hints.newWindow') }] : []
  const hints = handOffArmed && active === HAND_OFF_VALUE
    // Fork（almanac 命令面板評審）：等第二次 Enter 時只講送出與取消
    ? [{ key: '↵', label: t('palette.hints.send') }, { key: 'Esc', label: t('palette.hints.cancel') }]
    : fulltext
      ? [{ key: '↵', label: t('palette.hints.open') }, ...newWindowHint, { key: '⌫', label: t('palette.hints.back') }]
      : [{ key: '↵', label: t('palette.hints.open') }, ...newWindowHint, { key: '>', label: t('palette.hints.commands') }]
  const handOffRow = handOff && partner ? (
    <CommandItem
      value={HAND_OFF_VALUE}
      onSelect={() => { if (handOffArmed) void runHandOff(); else setHandOffArmed(true) }}
      aria-label={handOffArmed ? t('palette.handOff.confirmLabel', { name: partnerName, query: handOff }) : t('palette.handOff.label', { name: partnerName, query: handOff })}
      aria-describedby={handOffArmed ? 'palette-hand-off-consequence' : nextPartnerName ? 'palette-hand-off-hint' : undefined}
      className={handOffArmed ? 'flex-wrap v3:in-data-[slot=dialog-content]:h-auto v3:in-data-[slot=dialog-content]:min-h-8 v3:in-data-[slot=dialog-content]:py-1.5' : undefined}
    >
      {/* Fork（almanac 命令面板評審）：等第二次 Enter 時左邊一條品牌色，和一般選取區分 */}
      {handOffArmed ? <span aria-hidden className="absolute inset-y-1.5 left-0.5 w-0.5 rounded-full bg-brand" /> : null}
      <Send aria-hidden className={handOffArmed ? 'text-brand' : 'text-muted-ink'} />
      {/* 窄面板時夥伴名稱不讓位、查詢文字先截斷，列尾提示保持完整 */}
      <span className="max-w-[60%] shrink-0 truncate">{handOffArmed ? t('palette.handOff.confirm', { name: partnerName }) : t('palette.handOff.title', { name: partnerName })}</span>
      <span className="min-w-0 flex-1 truncate text-xs v3:text-ui-compact text-faint v3:text-muted-ink">{handOff}</span>
      {nextPartnerName && !handOffArmed ? (
        <span id="palette-hand-off-hint" aria-hidden className="shrink-0 text-xs v3:text-ui-compact text-muted-ink">{t('palette.handOff.switchHint', { name: nextPartnerName })}</span>
      ) : null}
      {handOffArmed ? (
        <span id="palette-hand-off-consequence" aria-hidden className="basis-full pl-6 text-xs v3:text-ui-compact text-muted-ink">{t('palette.handOff.consequence')}</span>
      ) : null}
    </CommandItem>
  ) : null
  const detailOf = (item: PaletteItem): string[] => {
    if (item.id !== active) return []
    if (item.kind === 'proposal') return item.detail ? [item.detail] : []
    if (item.kind === 'note') return notePreviews.get(item.id.slice(NOTE_PREFIX.length)) ?? []
    return []
  }

  return (
    <>
      <CommandDialog open={open} onOpenChange={setOpen} title={t('palette.title')} description={t('palette.description')}>
        <Command shouldFilter={false} loop value={active} onValueChange={setActive} onKeyDown={onPaletteKeyDown}>
          <CommandInput
            aria-label={placeholder}
            aria-describedby={HINTS_ID}
            value={query}
            onValueChange={setQuery}
            placeholder={placeholder}
            leading={fulltext ? (
              // Fork（almanac 命令面板評審）：內文模式的標籤；輸入框空白時按 ⌫ 移除（回一般模式）
              <button
                type="button"
                aria-label={t('palette.fulltext.chipRemove')}
                onClick={() => useAnywhereStore.getState().setPaletteMode('default')}
                className="inline-flex items-center gap-0.5 rounded-sm bg-hover py-px pl-1.5 pr-1 text-ui-compact font-medium text-ink hover:bg-active focus-visible:outline-2 focus-visible:outline-brand"
              >
                {t('palette.fulltext.chip')}
                <X aria-hidden className="size-3 text-muted-ink" />
              </button>
            ) : null}
          />
          <CommandList onPointerMove={() => { followFirst.current = false }}>
            {!fulltext && sections.length === 0 && !handOff && !fulltextEntry ? <CommandEmpty>{t('palette.empty')}</CommandEmpty> : null}
            {fulltext && !fulltextNoMatch && fulltextState.exact.length === 0 && fulltextState.related.length === 0 ? (
              <CommandEmpty>{fulltextEmpty}</CommandEmpty>
            ) : null}
            {fulltextNoMatch ? (
              <CommandGroup heading={fulltextEmpty}>
                <CommandItem value={FULLTEXT_EXIT_VALUE} onSelect={() => useAnywhereStore.getState().setPaletteMode('default')}>
                  <Undo2 aria-hidden className="text-muted-ink" />
                  <span className="min-w-0 truncate">{t('palette.fulltext.exit', { query: fulltextQuery })}</span>
                </CommandItem>
                {handOffRow}
              </CommandGroup>
            ) : null}
            {fulltext ? <PaletteFulltextGroups state={fulltextState} onOpen={(hit, keyword) => void openFulltextHit(hit, keyword)} /> : null}
            {sections.map(section => (
              <CommandGroup key={`${section.kind}:${section.group ?? ''}`} heading={heading(section)}>
                {section.items.map(item => {
                  const coreId = item.id.startsWith(CORE_PREFIX) ? item.id.slice(CORE_PREFIX.length) as CoreCommandId : null
                  const pluginCommand = byId.get(item.id)
                  const Icon = coreId ? CORE_COMMAND_ICONS[coreId] : pluginCommand ? getPluginIcon(pluginCommand.icon)
                    : item.kind === 'canvas' ? Shapes : item.kind === 'proposal' ? ClipboardList : FileText
                  const bookSpineShortcut = coreId && isBookSpineCommand(coreId)
                    ? editorShortcuts.find(item => item.id === coreId)?.value
                    : undefined
                  // Fork（almanac ALMNC-122.6）：鍵位一律來自指令清單；書背讀使用者自訂的鍵位設定
                  const shortcut = bookSpineShortcut ? shortcutSymbols(bookSpineShortcut) : coreId ? paletteShortcut(coreId) : undefined
                  // Fork（almanac ALMNC-122.7）：選中的提案／筆記行內展開摘要；摘要不算進項目名稱，改用 aria-describedby
                  const detail = detailOf(item)
                  const detailId = detail.length > 0 ? `palette-detail-${section.kind}-${section.group ?? ''}` : undefined
                  return (
                    <CommandItem
                      key={item.id}
                      value={item.id}
                      onSelect={() => void run(item)}
                      aria-describedby={detailId}
                      className={detail.length > 0 ? 'flex-wrap v3:in-data-[slot=dialog-content]:h-auto v3:in-data-[slot=dialog-content]:min-h-8 v3:in-data-[slot=dialog-content]:py-1.5' : undefined}
                    >
                      <Icon aria-hidden className="text-muted-ink" />
                      <span className="min-w-0 truncate">{item.title}</span>
                      {item.subtitle ? (
                        <span className="min-w-0 truncate text-xs v3:text-ui-compact text-faint v3:text-muted-ink">
                          {item.kind === 'note' ? paletteFolderLabel(item.subtitle, { dailyFolder, journal: t('palette.folder.journal') }) : item.subtitle}
                        </span>
                      ) : null}
                      {/* 快捷鍵膠囊：寬度一致、文字對 sunken 底達 4.5:1 */}
                      {shortcut ? <CommandShortcut><ShortcutKbd shortcut={shortcut} className="v3:min-w-9 v3:text-ink/75" /></CommandShortcut> : null}
                      {detailId ? (
                        <span id={detailId} aria-hidden className="basis-full pl-6 text-xs v3:text-ui-compact text-muted-ink">
                          {detail.map((line, index) => <span key={index} className="block truncate">{line}</span>)}
                        </span>
                      ) : null}
                    </CommandItem>
                  )
                })}
              </CommandGroup>
            ))}
            {titleNoMatch ? (
              <CommandGroup heading={t('palette.noTitleMatch', { query: fulltextEntry! })}>
                {handOffFirst ? handOffRow : null}
                <PaletteFulltextEntryItem query={fulltextEntry!} onSelect={() => useAnywhereStore.getState().setPaletteMode('fulltext')} />
                {handOffFirst ? null : handOffRow}
              </CommandGroup>
            ) : (
              <>
                {fulltextEntry ? (
                  <PaletteFulltextEntry query={fulltextEntry} onSelect={() => useAnywhereStore.getState().setPaletteMode('fulltext')} />
                ) : null}
                {!fulltext && handOffRow ? <CommandGroup heading={t('palette.group.partners')}>{handOffRow}</CommandGroup> : null}
              </>
            )}
          </CommandList>
          <div role="status" aria-live="polite" className="sr-only">{liveMessage}</div>
          {/* Fork（almanac 命令面板評審）：底部操作提示（真的元素，不放 dialog description：Scott 的自訂 CSS 會藏掉說明文字） */}
          {/* 輸入框的 aria-describedby 指到這裡，螢幕報讀也聽得到目前能按什麼 */}
          <div id={HINTS_ID} className="flex items-center gap-3 border-t border-line-soft px-3 py-1.5 text-ui-compact text-muted-ink">
            {hints.map(hint => (
              <span key={hint.label} className="inline-flex items-center gap-1">
                <kbd className="font-sans text-ink">{hint.key}</kbd>
                {hint.label}
              </span>
            ))}
          </div>
        </Command>
      </CommandDialog>
      {open ? <PaletteProposalFeed onCards={setProposalCards} /> : null}
      {livePagesEnabled && livePagesOpen ? (
        <LivePagesDialog key={workspacePath} onClose={() => setLivePagesOpen(false)} />
      ) : null}
    </>
  )
}
