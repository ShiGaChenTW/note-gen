'use client'

// Fork（almanac ALMNC-20）：v5 側欄，方案 B「導覽＋檔案樹」。left-sidebar.tsx 在 v3 時直接回傳這個元件。
// ALMNC-104：兩種樣式，設定 › 外觀 › 側欄樣式切換（stores/sidebar-style）。
// - 精簡單欄（compact，預設，提案第 1 版）：56px 頁首併入字標、搜尋、「＋」、收合；區段之間用留白，只留頁首與頁尾兩條線；
//   夥伴收成一列字塊；頁尾一列＝設定＋最近刪除圖示。
// - 圖示列＋面板（rail，提案第 3 版）：48px 圖示列（勾形標誌、五個導覽、夥伴、最近刪除、設定）＋面板（筆記庫名稱頁首、全部筆記、檔案樹）。
// 兩種都用選中列浮起（SELECTED_RAISED）；側欄不用品牌色。
import { useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react'
import { AlmanacWordmark } from '@/components/almanac-wordmark'
import { LeftSidebarToggleButton } from '@/components/shell-buttons'
import { TooltipProvider } from '@/components/ui/tooltip'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuShortcut, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ArrowDownToLine, CalendarCheck, CalendarDays, ChevronDown, ChevronRight, ListChecks, Library, MessageSquarePlus, MessagesSquare, MoreHorizontal, Plus, Search, Settings, Shapes, Trash2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Count } from '@/components/v3/count'
import { SectionLabel } from '@/components/v3/section-label'
import { ensureDefaultRoster, listAgentSettings } from '@/db/agents'
import { agentDisplayName } from '@/lib/agents/display'
import { useAgentTaskStore } from '@/lib/agent-tasks'
import { useAnywhereStore } from '@/lib/anywhere/store'
import { usePageVisibility } from '@/lib/fork-overlays/use-page-visibility'
import { useKnowledgeOverlay } from '@/lib/sidebar-v3/knowledge'
import { useNoteListStore } from '@/lib/note-list/note-list'
import { useSidebarCollapse, type SidebarSection } from '@/lib/sidebar-v3/collapse'
import { useSidebarStyleStore } from '@/stores/sidebar-style'
import { buildAgentRows, buildNav, runningAgentCount, type AgentRow, type NavKey, type NavRow } from '@/lib/sidebar-v3/nav'
import type { AgentSettings } from '@/lib/agents/settings'
import { useWeekOverlay } from '@/lib/week/overlay'
import { openAddSource, openNewConversation } from '@/lib/workbench/open'
import { useWorkbenchCount } from '@/lib/workbench/use-workbench'
import { cn } from '@/lib/utils'
import useArticleStore from '@/stores/article'
import useDecideStore from '@/stores/decide'
import useHomeStore from '@/stores/home'
import { useSettingsDialogStore } from '@/stores/settings-dialog'
import useSettingStore from '@/stores/setting'
import useThreadsStore from '@/stores/threads'
import useUpdateStore from '@/stores/update'
import useVaultIndexStore from '@/stores/vault-index'
import { createAndOpenCanvas } from '../canvas/open-canvas'
import { FileSidebar } from '../file'
import { FileActions } from '../file/file-actions'
import { SELECTED_RAISED, SIDEBAR_ROW, SIDEBAR_ROW_ACTIVE } from '../sidebar-row'
import { useVaultName } from './use-vault-name'

const ICONS: Record<NavKey, ComponentType<{ className?: string }>> = {
  today: CalendarCheck,
  decide: ListChecks,
  threads: MessagesSquare,
  knowledge: Library,
  plan: CalendarDays,
}

const OPEN: Record<NavKey, () => void> = {
  today: () => useHomeStore.getState().show(),
  decide: () => useDecideStore.getState().show(),
  threads: () => useThreadsStore.getState().show(),
  knowledge: () => useKnowledgeOverlay.getState().show(),
  plan: () => useWeekOverlay.getState().show(),
}

const ROW = 'flex h-7 w-full items-center gap-2 px-2 text-left text-ui-compact text-muted-ink'
/** 主要導覽的列：比檔案樹鬆（34px），圖示不加方塊底。 */
const NAV_ROW = 'flex h-[34px] w-full items-center gap-2.5 px-2.5 text-left text-ui-compact text-muted-ink'
/** 選中列左緣的墨色指示條：貼齊側欄左緣（區塊左右內距 10px）。 */
const NAV_INDICATOR = "relative before:absolute before:inset-y-2 before:-left-2.5 before:w-[3px] before:rounded-r-(--r-kbd) before:bg-ink before:content-['']"
/** 區段標題：可收合的放整列按鈕，動作鈕常駐在右側。 */
const SECTION_TITLE = 'flex h-6 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-(--r-kbd) px-1.5 text-left outline-none hover:text-ink focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ink/60'
const ICON_BUTTON = 'grid size-6 shrink-0 cursor-pointer place-items-center rounded-(--r) text-faint outline-none hover:bg-hover hover:text-ink focus-visible:ring-1 focus-visible:ring-ink/60'

function useAgentRows(): AgentRow[] {
  const [agents, setAgents] = useState<AgentSettings[]>([])
  const tasks = useAgentTaskStore(state => state.tasks)
  const settingsOpen = useSettingsDialogStore(state => state.open)

  // 設定裡新增或改名代理人後（設定視窗關閉）重讀一次；瀏覽器預覽沒有資料庫時維持空清單。
  useEffect(() => {
    if (settingsOpen) return
    // 開發預覽用（不進 production）：瀏覽器沒有 Tauri 資料庫，截圖時從頁面塞 window.__almanacAgentsDemo = AgentSettings[]
    let active = true
    // Fork（almanac ALMNC-54.2）：第一次使用時先建立預設的指揮官、秘書、研究員。
    ensureDefaultRoster().catch(() => false).then(() => listAgentSettings())
      .then(rows => { if (active) setAgents(rows) }).catch(() => undefined)
    return () => { active = false }
  }, [settingsOpen])

  // 開發預覽用（不進 production）：瀏覽器沒有 Tauri 資料庫，截圖時從頁面塞 window.__almanacAgentsDemo = AgentSettings[]
  const demo = process.env.NODE_ENV !== 'production'
    ? (window as unknown as { __almanacAgentsDemo?: AgentSettings[] }).__almanacAgentsDemo : undefined
  return useMemo(() => buildAgentRows(demo ?? agents, tasks), [demo, agents, tasks])
}

function openAgentSettings() {
  useSettingsDialogStore.getState().openSettings('general')
}

/** 區段標題：整列是收合鈕（讀屏名稱「收合／展開＋標題」），動作常駐在右側；收合狀態存在 store.json。 */
function SectionHeader({ section, collapsed, title, actions }: {
  section: SidebarSection
  collapsed: boolean
  title: string
  actions?: ReactNode
}) {
  const t = useTranslations('sidebarV3')
  const toggle = useSidebarCollapse(state => state.toggle)
  return (
    <div className="group/section mb-1 flex items-center gap-1 text-muted-ink">
      <button
        type="button"
        aria-expanded={!collapsed}
        aria-label={t(collapsed ? 'expandSection' : 'collapseSection', { title })}
        onClick={() => void toggle(section)}
        className={SECTION_TITLE}
      >
        <ChevronDown className={cn('size-3 shrink-0 text-faint transition-transform duration-100', collapsed && '-rotate-90')} aria-hidden />
        {/* Fork（almanac ALMNC-56.6，V11）：所有區段標題（夥伴、我的筆記）都用 SectionLabel。 */}
        <SectionLabel as="span" className="min-w-0 text-inherit"><span className="block truncate">{title}</span></SectionLabel>
      </button>
      {actions && <div className="flex shrink-0 items-center">{actions}</div>}
    </div>
  )
}

/** 一列（或圖示列）最多直接顯示幾位夥伴，其餘收進「更多夥伴」選單。200px 寬時頁首與夥伴列都放得下。 */
const VISIBLE_AGENT_CHIPS = 3

function AgentChip({ row, className }: { row: AgentRow; className?: string }) {
  const tRoles = useTranslations('agents.roles')
  const label = agentDisplayName(row, tRoles)
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={openAgentSettings}
      className={cn(ICON_BUTTON, 'rounded-(--r-row) border border-line bg-bg text-ui-numeric text-muted-ink',
        row.running && 'border-ink bg-ink font-semibold text-panel hover:bg-ink/85 hover:text-panel',
        !row.enabled && 'opacity-60', className)}
    >
      <span aria-hidden>{Array.from(row.name.trim())[0]}</span>
    </button>
  )
}

function AgentOverflowMenu({ rows, className, side }: { rows: AgentRow[]; className?: string; side?: 'right' | 'bottom' }) {
  const t = useTranslations('sidebarV3')
  const tRoles = useTranslations('agents.roles')
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={t('agents.more')} title={t('agents.more')} className={cn(ICON_BUTTON, 'data-[state=open]:bg-active', className)}>
          <MoreHorizontal className="size-4" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side={side} align="start" className="max-h-(--radix-dropdown-menu-content-available-height) overflow-y-auto">
        {rows.map(row => (
          <DropdownMenuItem key={row.id} onSelect={openAgentSettings}>
            {agentDisplayName(row, tRoles)}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function AgentSection() {
  const t = useTranslations('sidebarV3')
  const rows = useAgentRows()
  const running = runningAgentCount(rows)
  const overflow = rows.slice(VISIBLE_AGENT_CHIPS)
  const runningLabel = t('agents.running', { count: running })
  return (
    <section aria-label={t('agents.title')} className="mt-4 flex h-7 shrink-0 items-center gap-1 px-2.5 text-ui-compact text-muted-ink">
      <span className="mr-1 min-w-0 shrink truncate pl-1.5 font-medium">{t('agents.title')}</span>
      {rows.slice(0, VISIBLE_AGENT_CHIPS).map(row => <AgentChip key={row.id} row={row} className="size-[22px]" />)}
      {overflow.length > 0 && <AgentOverflowMenu rows={overflow} className="size-[22px]" />}
      {running > 0 && (
        <span className="ml-auto min-w-0 truncate whitespace-nowrap text-ui-numeric text-muted-ink" title={runningLabel}>
          <span className="sr-only">{runningLabel}</span>
          <span aria-hidden className="@min-[256px]/sidebar:hidden">{running > 99 ? '99+' : running}</span>
          <span aria-hidden className="hidden @min-[256px]/sidebar:inline">{runningLabel}</span>
        </span>
      )}
      <button type="button" title={t('agents.add')} aria-label={t('agents.add')} onClick={openAgentSettings} className={cn(ICON_BUTTON, running === 0 && 'ml-auto')}>
        <Plus className="size-3.5" aria-hidden />
      </button>
    </section>
  )
}

/** Fork（almanac ALMNC-54.17、79.3）：「全部筆記」一列開中間欄，列出整個 vault 的筆記（取代原本點標題開清單）。 */
function AllNotesRow({ className }: { className?: string }) {
  const t = useTranslations('sidebarV3')
  const rootListOpen = useNoteListStore(state => state.visible && state.folder === '')
  return (
    <button
      type="button"
      onClick={() => useNoteListStore.getState().show('')}
      aria-current={rootListOpen ? 'page' : undefined}
      className={cn(ROW, SIDEBAR_ROW, 'shrink-0', rootListOpen && SIDEBAR_ROW_ACTIVE, className)}
    >
      <Library className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{t('allNotes')}</span>
    </button>
  )
}

function FileTree() {
  return (
    <div className="-mx-1 min-h-0 flex-1 overflow-hidden [&_#article-sidebar]:bg-transparent">
      <FileSidebar />
    </div>
  )
}

function VaultSection() {
  const collapsed = useSidebarCollapse(state => state.vault)
  // ALMNC-43.12：標題顯示筆記庫資料夾的實際名稱，取不到時用「我的筆記」。
  const vaultName = useVaultName()
  return (
    <section aria-label={vaultName} className={cn('mt-4 flex min-h-0 flex-col px-2.5', collapsed ? 'shrink-0 pb-2.5' : 'flex-1')}>
      <SectionHeader
        section="vault"
        collapsed={collapsed}
        title={vaultName}
        actions={<FileActions persistentNew />}
      />
      {!collapsed && (
        <>
          <AllNotesRow className="mb-1" />
          <FileTree />
        </>
      )}
    </section>
  )
}

/**
 * Fork（almanac ALMNC-54.8、54.16、54.18、69.3、79.3）：搜尋右側一顆「＋」，選單裡是新增資料源（N）、新增對話（T）。
 * ALMNC-79.3：原本兩顆只有圖示的方塊看不出意思，收進有文字的選單。
 * ALMNC-93：加「新增畫布」（舊介面頁籤列的入口隨頁籤列拿掉），建立空白畫布後直接開啟。
 */
function QuickActions() {
  const t = useTranslations('workbench.quick')
  const tCanvas = useTranslations('canvas')
  // Fork（almanac ALMNC-56.4，A02）：單鍵 N／T 只在工作台開著、設定沒關時有效；只在那時標快捷鍵。
  const singleKeys = useSettingStore(state => state.workbenchSingleKeys !== false)
  const workbenchOpen = useDecideStore(state => state.visible)
  const keys = singleKeys && workbenchOpen
  const items: Array<{ key: string, icon: ComponentType<{ className?: string }>, label: string, shortcut?: string, onSelect: () => void }> = [
    { key: 'source', icon: ArrowDownToLine, label: t('addSource'), shortcut: keys ? 'N' : undefined, onSelect: openAddSource },
    { key: 'thread', icon: MessageSquarePlus, label: t('newThread'), shortcut: keys ? 'T' : undefined, onSelect: () => void openNewConversation() },
    { key: 'canvas', icon: Shapes, label: t('newCanvas'), onSelect: () => void createAndOpenCanvas(tCanvas('templates.blank')) },
  ]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t('label')}
          data-testid="sidebar-quick"
          className="grid size-[30px] shrink-0 cursor-pointer place-items-center rounded-(--r) text-ink outline-none hover:bg-hover focus-visible:ring-1 focus-visible:ring-ink/60 data-[state=open]:bg-active"
        >
          <Plus className="size-4" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {items.map(item => {
          const Icon = item.icon
          return (
            <DropdownMenuItem key={item.key} data-quick={item.key} aria-keyshortcuts={item.shortcut} onSelect={item.onSelect}>
              <Icon className="size-4 text-muted-ink" aria-hidden />
              {item.label}
              {item.shortcut && <DropdownMenuShortcut>{item.shortcut}</DropdownMenuShortcut>}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** 設定與最近刪除兩個入口的狀態與動作（兩種樣式共用）。 */
function useSettingsEntries() {
  const { open, activeSection, openSettings, closeSettings } = useSettingsDialogStore()
  const hasUpdate = useUpdateStore(state => state.hasUpdate)
  const trashOpen = open && activeSection === 'trash'
  const generalOpen = open && activeSection !== 'trash'
  return {
    trashOpen,
    generalOpen,
    /** 更新紅點：設定沒開時顯示在設定入口上。 */
    showUpdateDot: hasUpdate && !open,
    toggleTrash: () => trashOpen ? closeSettings() : openSettings('trash'),
    toggleGeneral: () => generalOpen ? closeSettings() : openSettings(activeSection === 'trash' ? 'general' : undefined),
  }
}

/** 頁尾一列：設定（含更新紅點）＋最近刪除圖示（ALMNC-79.3、84.6；ALMNC-104.1 併成一列）。 */
function SettingsRow() {
  const t = useTranslations('sidebarV3')
  const tTrash = useTranslations('settings.trash')
  const entries = useSettingsEntries()
  return (
    <div className="mt-auto flex shrink-0 items-center gap-1 border-t border-line px-2.5 py-2">
      <button
        type="button"
        onClick={entries.toggleGeneral}
        aria-pressed={entries.generalOpen}
        className={cn(ROW, SIDEBAR_ROW, 'min-w-0 flex-1', entries.generalOpen && SIDEBAR_ROW_ACTIVE)}
      >
        <Settings className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{t('settings')}</span>
        {entries.showUpdateDot && <span aria-hidden className="size-2 shrink-0 rounded-full bg-danger" />}
      </button>
      <button
        type="button"
        onClick={entries.toggleTrash}
        aria-pressed={entries.trashOpen}
        aria-label={tTrash('title')}
        title={tTrash('title')}
        className={cn(ICON_BUTTON, SIDEBAR_ROW, 'size-7', entries.trashOpen && SIDEBAR_ROW_ACTIVE)}
      >
        <Trash2 className="size-4 shrink-0" aria-hidden />
      </button>
    </div>
  )
}

/** 搜尋（⌘K 開命令面板）、「＋」選單、收合鈕：兩種樣式的頁首共用。 */
function HeaderTools() {
  const t = useTranslations('sidebarV3')
  return (
    <>
      <button
        type="button"
        aria-label={t('search')}
        aria-keyshortcuts="Meta+K"
        title={`${t('search')} ⌘K`}
        onClick={() => useAnywhereStore.getState().setPaletteOpen(true)}
        className={cn(ICON_BUTTON, 'size-7')}
      >
        <Search className="size-4" aria-hidden />
      </button>
      <QuickActions />
      <TooltipProvider>
        <LeftSidebarToggleButton className="size-7" />
      </TooltipProvider>
    </>
  )
}

/** 精簡單欄的 56px 頁首：字標（寬度 227px 以下改勾形標誌）＋共用工具，底線和主區頁首切齊。 */
function SidebarHeader() {
  return (
    <header className="flex h-14 shrink-0 items-center gap-px border-b border-line pr-1.5 pl-3.5" data-sidebar-brand>
      <AlmanacWordmark monochrome className="h-[15px] text-ink @max-[227px]/sidebar:hidden" />
      <AlmanacWordmark monochrome markOnly className="hidden h-[18px] text-ink @max-[227px]/sidebar:block" />
      <span className="flex-1" />
      <HeaderTools />
    </header>
  )
}

function useNavRows(): NavRow[] {
  // Fork（almanac ALMNC-54.14）：和今天頁「工作台 · N 件」同一個數字。
  const decideCount = useWorkbenchCount()
  const visibility = usePageVisibility()
  return buildNav({ decideCount, visibility })
}

function CompactNav() {
  const t = useTranslations('sidebarV3')
  const nav = useNavRows()
  return (
    <div className="shrink-0 px-2.5 pt-2.5">
      <nav aria-label={t('navLabel')} className="flex flex-col gap-px">
        {nav.map(row => {
          const Icon = ICONS[row.key]
          return (
            <button
              key={row.key}
              type="button"
              onClick={OPEN[row.key]}
              aria-current={row.active ? 'page' : undefined}
              className={cn(NAV_ROW, SIDEBAR_ROW, row.active && [SIDEBAR_ROW_ACTIVE, SELECTED_RAISED, NAV_INDICATOR])}
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{t(`nav.${row.key}`)}</span>
              <Count value={row.count} max={99} emphasis={row.key === 'decide'} label={t('count', { count: row.count })} />
              {row.active && !row.count && <ChevronRight className="size-3.5 shrink-0 text-muted-ink" aria-hidden />}
            </button>
          )
        })}
      </nav>
    </div>
  )
}

/** 圖示列的按鈕：36×34，滑過有名稱提示（title），讀屏名稱是文字本身。 */
const RAIL_BUTTON = 'relative grid h-[34px] w-9 shrink-0 cursor-pointer place-items-center rounded-(--r-row) text-muted-ink outline-none transition-colors duration-100 hover:bg-hover hover:text-ink focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ink/60'

function RailNav() {
  const t = useTranslations('sidebarV3')
  const nav = useNavRows()
  return (
    <nav aria-label={t('navLabel')} className="flex flex-col items-center gap-1">
      {nav.map(row => {
        const Icon = ICONS[row.key]
        const label = t(`nav.${row.key}`)
        const countLabel = t('count', { count: row.count })
        return (
          <button
            key={row.key}
            type="button"
            onClick={OPEN[row.key]}
            aria-current={row.active ? 'page' : undefined}
            title={row.count ? `${label} · ${countLabel}` : label}
            className={cn(RAIL_BUTTON, row.active && [SIDEBAR_ROW_ACTIVE, SELECTED_RAISED])}
          >
            <Icon className="size-[18px]" aria-hidden />
            <span className="sr-only">{label}</span>
            {row.count > 0 && (
              <span className="absolute top-px right-px rounded-full bg-ink px-1 font-mono text-xs leading-4 font-semibold text-panel tabular-nums">
                <span aria-hidden>{row.count > 99 ? '99+' : row.count}</span>
                <span className="sr-only">{countLabel}</span>
              </span>
            )}
          </button>
        )
      })}
    </nav>
  )
}

function RailAgents() {
  const t = useTranslations('sidebarV3')
  const rows = useAgentRows()
  const overflow = rows.slice(VISIBLE_AGENT_CHIPS)
  return (
    <section aria-label={t('agents.title')} className="flex flex-col items-center gap-1">
      {rows.slice(0, VISIBLE_AGENT_CHIPS).map(row => <AgentChip key={row.id} row={row} className="size-6" />)}
      {overflow.length > 0 && <AgentOverflowMenu rows={overflow} side="right" className="size-6" />}
      <button type="button" title={t('agents.add')} aria-label={t('agents.add')} onClick={openAgentSettings} className={cn(ICON_BUTTON, 'size-6')}>
        <Plus className="size-3.5" aria-hidden />
      </button>
    </section>
  )
}

/** 圖示列底部：最近刪除與設定（更新紅點在設定上）。 */
function RailSettings() {
  const t = useTranslations('sidebarV3')
  const tTrash = useTranslations('settings.trash')
  const entries = useSettingsEntries()
  return (
    <div className="mt-auto flex flex-col items-center gap-1">
      <button
        type="button"
        onClick={entries.toggleTrash}
        aria-pressed={entries.trashOpen}
        aria-label={tTrash('title')}
        title={tTrash('title')}
        className={cn(RAIL_BUTTON, entries.trashOpen && SIDEBAR_ROW_ACTIVE)}
      >
        <Trash2 className="size-[18px]" aria-hidden />
      </button>
      <button
        type="button"
        onClick={entries.toggleGeneral}
        aria-pressed={entries.generalOpen}
        aria-label={t('settings')}
        title={t('settings')}
        className={cn(RAIL_BUTTON, entries.generalOpen && SIDEBAR_ROW_ACTIVE)}
      >
        <Settings className="size-[18px]" aria-hidden />
        {entries.showUpdateDot && <span aria-hidden className="absolute top-1.5 right-1.5 size-2 rounded-full bg-danger" />}
      </button>
    </div>
  )
}

/** 圖示列＋面板（ALMNC-104.3，提案第 3 版）：圖示列固定 48px，面板吃剩下的寬度，檔案樹佔滿面板剩餘高度。 */
function RailLayout() {
  const vaultName = useVaultName()
  return (
    <>
      <div className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-line pb-2">
        <div className="mb-1.5 grid h-14 w-full shrink-0 place-items-center border-b border-line" data-sidebar-brand>
          <AlmanacWordmark monochrome markOnly className="h-[18px] text-ink" />
        </div>
        <RailNav />
        <div aria-hidden className="my-2 h-px w-6 shrink-0 bg-line" />
        <RailAgents />
        <RailSettings />
      </div>
      <div className="@container/sidebar flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-px border-b border-line pr-1.5 pl-3.5">
          <h2 className="min-w-0 flex-1 truncate text-ui-compact font-semibold text-ink" title={vaultName}>{vaultName}</h2>
          <HeaderTools />
        </header>
        <section aria-label={vaultName} className="group/section flex min-h-0 flex-1 flex-col px-2.5 pt-2.5">
          <div className="mb-1 flex shrink-0 items-center gap-1">
            <AllNotesRow className="min-w-0 flex-1" />
            <div className="flex shrink-0 items-center"><FileActions persistentNew /></div>
          </div>
          <FileTree />
        </section>
      </div>
    </>
  )
}

export function SidebarV3() {
  const load = useSidebarCollapse(state => state.load)
  const style = useSidebarStyleStore(state => state.style)

  useEffect(() => { void load() }, [load])
  // 開發預覽用（不進 production）：截圖時從頁面塞示範檔案樹，window.__almanacSidebar.article.setState({ fileTree })；資料夾筆記數用 vaultIndex.replaceAll
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') (window as unknown as Record<string, unknown>).__almanacSidebar = { article: useArticleStore, setting: useSettingStore, vaultIndex: useVaultIndexStore }
  }, [])

  if (style === 'rail') {
    return (
      <div className="@container/sidebar h-full w-full border-r border-line bg-panel" data-left-sidebar data-sidebar-v3 data-sidebar-style="rail">
        {/* 左欄收合時面板縮到 0，但 48px 圖示列有固定寬度會留在 DOM 裡被裁掉；
            寬度小於 40px 就整個 invisible，讓收起來的按鈕不能被 Tab 到、讀屏也不唸 */}
        <div className="flex h-full w-full @max-[40px]/sidebar:invisible">
          <RailLayout />
        </div>
      </div>
    )
  }

  return (
    <div className="@container/sidebar flex h-full w-full flex-col border-r border-line bg-panel" data-left-sidebar data-sidebar-v3 data-sidebar-style="compact">
      <SidebarHeader />
      <CompactNav />
      <AgentSection />
      <VaultSection />
      <SettingsRow />
    </div>
  )
}
