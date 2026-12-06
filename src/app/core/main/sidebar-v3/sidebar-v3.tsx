'use client'

// Fork（almanac ALMNC-20）：v5 側欄，方案 B「導覽＋檔案樹」。left-sidebar.tsx 在 v3 時直接回傳這個元件。
// ALMNC-120.4（S3，設計規範 v1.1「側欄版型」）：由上而下是頂端（S2 的 sidebar-v3-header）、六個導覽（不加小標）、
// 筆記庫（全部筆記＋檔案樹，往下長）、貼底的夥伴與標籤、最底一列（說明｜新增選單、最近刪除、設定）。
// hover 一律 bg-hover，選中一律 sidebar-row.ts 的 SIDEBAR_ROW_ACTIVE（--sel 底、brand 圖示）。
import { useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuShortcut, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ArrowDownToLine, BookOpen, CalendarDays, ChevronDown, CircleHelp, Globe2, Layers, LayoutGrid, Library, MessageSquarePlus, MessagesSquare, NotebookPen, Plus, Settings, Shapes, SquareCheck, Trash2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { ensureDefaultRoster, listAgentSettings } from '@/db/agents'
import { agentDisplayName } from '@/lib/agents/display'
import { useAgentTaskStore } from '@/lib/agent-tasks'
import { usePageVisibility } from '@/lib/fork-overlays/use-page-visibility'
import { openV3Page } from '@/lib/sidebar-v3/open-page'
import { useNoteListStore } from '@/lib/note-list/note-list'
import { useSidebarCollapse, type SidebarSection } from '@/lib/sidebar-v3/collapse'
import { useOrganizeTools } from '@/lib/sidebar-v3/knowledge'
import { buildAgentRows, buildNav, runningAgentCount, type AgentRow, type NavKey } from '@/lib/sidebar-v3/nav'
import type { AgentSettings } from '@/lib/agents/settings'
import { openAddSource, openNewConversation } from '@/lib/workbench/open'
import { useWorkbenchCount } from '@/lib/workbench/use-workbench'
import { cn } from '@/lib/utils'
import useArticleStore from '@/stores/article'
import useDecideStore from '@/stores/decide'
import { useSettingsDialogStore } from '@/stores/settings-dialog'
import useSettingStore from '@/stores/setting'
import useThreadsStore from '@/stores/threads'
import useVaultIndexStore, { selectAllTasks, selectTagTree } from '@/stores/vault-index'
import type { TagNode } from '@/lib/vault-index/tags'
import { createAndOpenCanvas } from '../canvas/open-canvas'
import { requestNewBrowserTab } from '../editor/browser-tab-request'
import { FileSidebar } from '../file'
import { FileActions } from '../file/file-actions'
import { SIDEBAR_ROW, SIDEBAR_ROW_ACTIVE } from '../sidebar-row'
import { SidebarV3Header } from './sidebar-v3-header'
import { useVaultName } from './use-vault-name'

const ICONS: Record<NavKey, ComponentType<{ className?: string }>> = {
  overview: LayoutGrid,
  workbench: Layers,
  calendar: CalendarDays,
  journal: NotebookPen,
  todos: SquareCheck,
  knowledge: BookOpen,
}

// ALMNC-120.4（S3，設計規範 v1.1「側欄版型」）：導覽列高 32、樹列高 28、圖示 16、計數 12px tabular-nums 右對齊（最小寬 24）。
const ROW = 'flex h-7 w-full items-center gap-2 px-2 text-left text-ui-compact text-muted-ink'
/** 主要導覽的列：高 32、左右內縮 8，不加小標。 */
const NAV_ROW = 'flex h-8 w-full items-center gap-2 px-2 text-left text-ui-compact text-muted-ink'
/** 列右側的計數：12px、tabular-nums、最小寬 24、靠右。 */
const ROW_COUNT = 'min-w-6 shrink-0 text-right text-ui-meta tabular-nums text-muted-ink'
/** 區段標題（筆記庫、夥伴、標籤）：11／500 muted，不加字距、不轉大寫；列高 32。 */
const SECTION_ROW = 'flex h-8 shrink-0 items-center gap-1 pr-1 pl-2 text-ui-numeric font-medium text-muted-ink'
/** 可收合的區段標題：整段文字是收合鈕，箭頭只在滑過或鍵盤聚焦時出現。 */
const SECTION_TITLE = 'group/title -ml-1 flex h-6 min-w-0 flex-1 cursor-pointer items-center gap-1 rounded-(--r-sm) px-1 text-left outline-none hover:text-ink focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ink/60'
/** 夥伴方塊：28×28、圓角 6；選中＝--sel 底＋brand 字。 */
const COMPANION_BUTTON = 'relative grid size-7 shrink-0 cursor-pointer place-items-center rounded-(--r-ctl) bg-hover text-ui-meta text-muted-ink outline-none hover:bg-active hover:text-ink focus-visible:ring-1 focus-visible:ring-ink/60'
const COMPANION_SELECTED = 'bg-sel font-semibold text-brand hover:bg-sel hover:text-brand'
/** 執行中：8px 圓點在方塊外右上角（偏 2px），外圈 2px 取側欄底色。 */
const RUNNING_DOT = 'pointer-events-none absolute -top-0.5 -right-0.5 size-2 rounded-full bg-brand shadow-[0_0_0_2px_var(--chrome)]'
const ICON_BUTTON = 'grid size-7 shrink-0 cursor-pointer place-items-center rounded-(--r-ctl) text-muted-ink outline-none hover:bg-hover hover:text-ink focus-visible:ring-1 focus-visible:ring-ink/60'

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
  // Fork（almanac ALMNC-83.5）：Agent 設定區搬到夥伴分頁
  useSettingsDialogStore.getState().openSettings('partners')
}

/**
 * 區段標題：標題文字是收合鈕（讀屏名稱「收合／展開＋標題」），右側放數字或動作；收合狀態存在 store.json。
 * ALMNC-120.4：11／500 muted，箭頭只在滑過或聚焦時出現（原型沒有箭頭）。
 */
function SectionHeader({ section, collapsed, title, aside, actions }: {
  section: SidebarSection
  collapsed: boolean
  title: string
  aside?: ReactNode
  actions?: ReactNode
}) {
  const t = useTranslations('sidebarV3')
  const toggle = useSidebarCollapse(state => state.toggle)
  return (
    <div className={cn('group/section', SECTION_ROW)}>
      <button
        type="button"
        aria-expanded={!collapsed}
        aria-label={t(collapsed ? 'expandSection' : 'collapseSection', { title })}
        onClick={() => void toggle(section)}
        className={SECTION_TITLE}
      >
        <span className="min-w-0 truncate">{title}</span>
        <ChevronDown
          className={cn(
            'size-3 shrink-0 text-muted-ink opacity-0 transition-[opacity,transform] duration-100 group-hover/title:opacity-100 group-focus-visible/title:opacity-100',
            collapsed && '-rotate-90 opacity-100',
          )}
          aria-hidden
        />
      </button>
      {aside}
      {actions && <div className="flex shrink-0 items-center">{actions}</div>}
    </div>
  )
}

function AgentSection() {
  const t = useTranslations('sidebarV3')
  const tRoles = useTranslations('agents.roles')
  const collapsed = useSidebarCollapse(state => state.agents)
  const rows = useAgentRows()
  const running = runningAgentCount(rows)
  const chatOpen = useThreadsStore(state => state.visible)
  const chatLabel = t('agents.chat')

  return (
    <section aria-label={t('agents.title')}>
      <SectionHeader
        section="agents"
        collapsed={collapsed}
        title={t('agents.title')}
        aside={running > 0
          ? <span className="shrink-0 pr-1 text-ui-numeric font-normal tabular-nums text-muted-ink">{t('agents.running', { count: running })}</span>
          : undefined}
        actions={(
          <button
            type="button"
            title={t('agents.add')}
            aria-label={t('agents.add')}
            onClick={openAgentSettings}
            className={cn(ICON_BUTTON, 'size-6 opacity-0 transition-opacity duration-100 group-hover/section:opacity-100 focus-visible:opacity-100')}
          >
            <Plus className="size-4" aria-hidden />
          </button>
        )}
      />
      <ul role="list" className="flex min-w-0 flex-wrap items-center gap-2 px-2 pt-1 pb-2">
        <li>
          <button
            type="button"
            title={chatLabel}
            aria-label={chatLabel}
            aria-current={chatOpen ? 'page' : undefined}
            onClick={() => openV3Page('threads')}
            className={cn(COMPANION_BUTTON, chatOpen && COMPANION_SELECTED)}
          >
            <MessagesSquare className="size-4" aria-hidden />
          </button>
        </li>
        {!collapsed && rows.map(row => {
          const label = agentDisplayName(row, tRoles)
          return (
            <li key={row.id}>
              <button
                type="button"
                title={label}
                aria-label={label}
                onClick={openAgentSettings}
                className={cn(COMPANION_BUTTON, !row.enabled && 'opacity-60')}
              >
                {t(`agents.initials.${row.role}`)}
                {row.running && <span className={RUNNING_DOT} aria-hidden />}
              </button>
            </li>
          )
        })}
        {!collapsed && rows.length === 0 && (
          <li>
            <button type="button" onClick={openAgentSettings} className={cn(ROW, SIDEBAR_ROW)}>
              <Plus className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{t('agents.addFirst')}</span>
            </button>
          </li>
        )}
      </ul>
    </section>
  )
}

/** 標籤：小標加標籤數；點開工作台整理分頁的「標籤」工具。 */
function TagsRow() {
  const t = useTranslations('sidebarV3')
  const tree = useVaultIndexStore(selectTagTree)
  const count = useMemo(() => countTags(tree), [tree])
  const label = t('tags')
  return (
    <button
      type="button"
      onClick={() => useOrganizeTools.getState().show('noteTags')}
      aria-label={count > 0 ? `${label} ${t('tagCount', { count })}` : label}
      className={cn(SECTION_ROW, SIDEBAR_ROW, 'w-full pr-2 text-left')}
    >
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count > 0 && <span className="shrink-0 font-normal tabular-nums">{count > 999 ? '999+' : count}</span>}
    </button>
  )
}

function countTags(nodes: readonly TagNode[]): number {
  return nodes.reduce((total, node) => total + 1 + countTags(node.children), 0)
}

function VaultSection() {
  const t = useTranslations('sidebarV3')
  const collapsed = useSidebarCollapse(state => state.vault)
  // Fork（almanac ALMNC-54.17、79.3）：「全部筆記」一列開中間欄，列出整個 vault 的筆記（取代原本點標題開清單）。
  const rootListOpen = useNoteListStore(state => state.visible && state.folder === '')
  // ALMNC-43.12：標題顯示筆記庫資料夾的實際名稱，取不到時用「我的筆記」。
  const vaultName = useVaultName()
  return (
    <section aria-label={vaultName} className={cn('mt-2 flex min-h-0 flex-col', collapsed ? 'shrink-0' : 'flex-1')}>
      <SectionHeader
        section="vault"
        collapsed={collapsed}
        title={vaultName}
        actions={<FileActions persistentNew />}
      />
      {!collapsed && (
        <>
          <button
            type="button"
            onClick={() => useNoteListStore.getState().show('')}
            aria-current={rootListOpen ? 'page' : undefined}
            className={cn(ROW, SIDEBAR_ROW, 'shrink-0', rootListOpen && SIDEBAR_ROW_ACTIVE)}
          >
            <Library className={cn('size-4 shrink-0', !rootListOpen && 'text-muted-ink')} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{t('allNotes')}</span>
          </button>
          <div className="-mx-1 min-h-0 flex-1 overflow-hidden [&_#article-sidebar]:bg-transparent">
            <FileSidebar />
          </div>
        </>
      )}
    </section>
  )
}

/**
 * Fork（almanac ALMNC-54.8、54.16、54.18、69.3、79.3）：搜尋右側一顆「＋」，選單裡是新增資料源（N）、新增對話（T）。
 * ALMNC-79.3：原本兩顆只有圖示的方塊看不出意思，收進有文字的選單。
 * ALMNC-93：加「新增畫布」（舊介面頁籤列的入口隨頁籤列拿掉），建立空白畫布後直接開啟。
 * ALMNC-120.4：搜尋框拿掉（搜尋移到頂端圖示），選單鈕搬到最底一列，和說明、設定並排。
 * ALMNC-111.6：加「新增瀏覽器分頁」，在作用中群組開一個瀏覽器分頁（舊介面頁籤列「＋」的入口）。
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
    { key: 'browser', icon: Globe2, label: t('newBrowser'), onSelect: () => { requestNewBrowserTab() } },
  ]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t('label')}
          data-testid="sidebar-quick"
          title={t('label')}
          className={cn(ICON_BUTTON, 'data-[state=open]:bg-hover data-[state=open]:text-ink')}
        >
          <Plus className="size-4" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-48">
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

/**
 * 最底一列（ALMNC-79.3、84.6、120.4）：48 高、上方 1px 線。左邊說明，右邊新增選單、最近刪除、設定，都是 28×28 圖示鈕。
 * 原型只有說明與設定兩顆；新增選單與最近刪除是原本側欄的入口，照最接近原型的方式併進這一列。
 */
function SidebarFooter() {
  const t = useTranslations('sidebarV3')
  const tTrash = useTranslations('settings.trash')
  const { open, activeSection, openSettings, closeSettings } = useSettingsDialogStore()
  const trashOpen = open && activeSection === 'trash'
  const helpOpen = open && activeSection === 'about'
  const generalOpen = open && activeSection !== 'trash' && activeSection !== 'about'
  return (
    <div className="mt-2 flex h-12 shrink-0 items-center gap-1 border-t border-line px-3">
      <button
        type="button"
        title={t('help')}
        aria-label={t('help')}
        aria-pressed={helpOpen}
        onClick={() => helpOpen ? closeSettings() : openSettings('about')}
        className={cn(ICON_BUTTON, helpOpen && SIDEBAR_ROW_ACTIVE)}
      >
        <CircleHelp className="size-4" aria-hidden />
      </button>
      <span className="flex-1" />
      <QuickActions />
      <button
        type="button"
        title={tTrash('title')}
        aria-label={tTrash('title')}
        aria-pressed={trashOpen}
        onClick={() => trashOpen ? closeSettings() : openSettings('trash')}
        className={cn(ICON_BUTTON, trashOpen && SIDEBAR_ROW_ACTIVE)}
      >
        <Trash2 className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        title={t('settings')}
        aria-label={t('settings')}
        aria-pressed={generalOpen}
        onClick={() => generalOpen ? closeSettings() : openSettings(activeSection === 'trash' || activeSection === 'about' ? 'general' : undefined)}
        className={cn(ICON_BUTTON, generalOpen && SIDEBAR_ROW_ACTIVE)}
      >
        <Settings className="size-4" aria-hidden />
      </button>
    </div>
  )
}

export function SidebarV3() {
  const t = useTranslations('sidebarV3')
  const load = useSidebarCollapse(state => state.load)
  // Fork（almanac ALMNC-54.14）：和今天頁「工作台 · N 件」同一個數字。
  const decideCount = useWorkbenchCount()
  const tasks = useVaultIndexStore(selectAllTasks)
  const todoCount = useMemo(() => tasks.filter(task => !task.done).length, [tasks])
  const visibility = usePageVisibility()
  const nav = buildNav({ decideCount, todoCount, visibility })

  useEffect(() => { void load() }, [load])
  // 開發預覽用（不進 production）：截圖時從頁面塞示範檔案樹，window.__almanacSidebar.article.setState({ fileTree })；資料夾筆記數用 vaultIndex.replaceAll
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') (window as unknown as Record<string, unknown>).__almanacSidebar = { article: useArticleStore, setting: useSettingStore, vaultIndex: useVaultIndexStore }
  }, [])

  return (
    <div className="flex h-full w-full flex-col bg-chrome" data-left-sidebar data-sidebar-v3>
      {/* Fork（almanac ALMNC-120.3）：側欄頂端（紅綠燈列、字標與筆記庫、新增資料源），從視窗上緣開始。 */}
      <SidebarV3Header />
      {/* ALMNC-120.4：導覽（不加小標）→ 筆記庫檔案樹往下長；夥伴、標籤、最底一列貼底。 */}
      <div className="flex min-h-0 flex-1 flex-col px-3">
        <nav aria-label={t('navLabel')} className="flex shrink-0 flex-col">
          {nav.map(row => {
            const Icon = ICONS[row.key]
            const label = t(`nav.${row.key}`)
            const countLabel = t(row.key === 'todos' ? 'todoCount' : 'count', { count: row.count })
            return (
              <button
                key={row.key}
                type="button"
                onClick={() => openV3Page(row.key)}
                aria-current={row.active ? 'page' : undefined}
                aria-label={row.count > 0 ? `${label} ${countLabel}` : undefined}
                className={cn(NAV_ROW, SIDEBAR_ROW, row.active && SIDEBAR_ROW_ACTIVE)}
              >
                <Icon className={cn('size-4 shrink-0', !row.active && 'text-muted-ink')} aria-hidden />
                <span className="min-w-0 flex-1 truncate">{label}</span>
                {row.count > 0 && <span className={ROW_COUNT}>{row.count > 99 ? '99+' : row.count}</span>}
              </button>
            )
          })}
        </nav>
        <VaultSection />
      </div>
      <div className="shrink-0 px-3">
        <AgentSection />
        <TagsRow />
      </div>
      <SidebarFooter />
    </div>
  )
}
