'use client'

// Fork（almanac ALMNC-54.17）：V3「我的筆記」的中間欄。點側欄「我的筆記」或其中的資料夾時出現，
// 列出該資料夾（含子資料夾）的筆記，最近修改的在上（編輯區工具列置頂的排最前面）；點一列在右邊編輯器打開，開著的那篇標成選中。
// 其他 V3 頁面（今天、工作台、對話⋯⋯）打開時由 linkExclusiveOverlays 收起，classic 不顯示。
// Fork（almanac ALMNC-56.7，A07）：頁首有關閉鈕、清單裡按 Esc 收起；中間面板窄於約 640 px 時自動收起。
// Fork（almanac ALMNC-56.3 P03）：清單虛擬化（和檔案樹一樣用 @tanstack/react-virtual），只畫看得到的列；
// 自動存檔只把變動的那一則搬到該在的位置（nextNoteList），不重排整份清單，其他列的物件不變、不重繪。
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { FileText, X } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useIsMobile } from '@/hooks/use-mobile'
import useDecideStore from '@/stores/decide'
import useWorkbenchStore from '@/stores/workbench'
import { EmptyState } from '@/components/v3/empty-state'
import { useUiV3 } from '@/lib/fork-ui'
import { crossedBelow, folderName, nextNoteList, relativeTimeLabel, useNoteListStore, type NoteListItem, type NoteListSnapshot } from '@/lib/note-list/note-list'
import { noteMarksWorkspaceKey } from '@/lib/note-toolbar/note-marks'
import { cn } from '@/lib/utils'
import useArticleStore from '@/stores/article'
import useNoteMarksStore, { selectWorkspaceMarks } from '@/stores/note-marks'
import useSettingStore from '@/stores/setting'
import useVaultIndexStore from '@/stores/vault-index'
import { SELECTED_RAISED, SIDEBAR_ROW } from '../sidebar-row'
import { useDragWidth } from '@/hooks/use-drag-width'
import { useDecisions } from '@/lib/decide/use-decisions'
import { Segmented } from '@/components/v3/segmented'
import { filterProjectNotes, isProjectsFolder, pendingProposalNotePaths, PROJECT_FILTERS, type ProjectFilter } from '@/lib/note-list/project-filter'

const NOTE_LIST_MIN_WIDTH = 220
const NOTE_LIST_MAX_WIDTH = 480
import { useVaultName } from '../sidebar-v3/use-vault-name'

/** 每分鐘重算一次相對時間（「現在」→「1 分鐘前」）。 */
function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}

export function NoteListColumn() {
  const isV3 = useUiV3()
  const visible = useNoteListStore(state => state.visible)
  const folder = useNoteListStore(state => state.folder)
  if (!isV3 || !visible) return null
  return <NoteList key={folder} />
}

/** 量中間面板（清單的父層）寬度；從夠寬變窄時收起清單。 */
function useAutoCollapse(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const panel = ref.current?.parentElement
    if (!panel || typeof ResizeObserver === 'undefined') return
    let previous: number | null = null
    const observer = new ResizeObserver(entries => {
      const width = entries[entries.length - 1]?.contentRect.width ?? panel.getBoundingClientRect().width
      if (crossedBelow(previous, width)) useNoteListStore.getState().hide()
      previous = width
    })
    observer.observe(panel)
    return () => observer.disconnect()
  }, [ref])
}

/**
 * 關閉清單（關閉鈕或 Esc）時焦點不掉到 body（ALMNC-56 重跑稽核）：回到打開清單的那個控制項（側欄「我的筆記」或資料夾列）；
 * 它不在了就回到編輯器。只在焦點原本在清單裡（或在 body）時才搬，自動收起不動焦點。
 */
export function focusAfterNoteListClose(opener: HTMLElement | null) {
  const target = opener?.isConnected ? opener : document.querySelector<HTMLElement>('.ProseMirror[contenteditable="true"]')
  target?.focus()
}

function NoteList() {
  const t = useTranslations('sidebarV3')
  const isMobile = useIsMobile()
  const [selecting, setSelecting] = useState(false)
  const selectButton = useRef<HTMLButtonElement>(null)
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set())
  const togglePick = useCallback((path: string) => setPicked(previous => {
    const next = new Set(previous)
    if (next.has(path)) next.delete(path)
    else next.add(path)
    return next
  }), [])
  const ref = useRef<HTMLElement>(null)
  useAutoCollapse(ref)
  // ALMNC-62：右緣可以拖曳調寬（220–480 px），記在 localStorage；ALMNC-120 S4：預設 320（設計規範 v1.1 清單寬）
  const { width, handleProps } = useDragWidth('almanac:note-list-width', 320, NOTE_LIST_MIN_WIDTH, NOTE_LIST_MAX_WIDTH)
  const locale = useLocale()
  const folder = useNoteListStore(state => state.folder)
  // 記下打開（或換資料夾）時的焦點所在，就是打開清單的那個控制項
  const openerRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const active = document.activeElement
    if (active instanceof HTMLElement && active !== document.body && !ref.current?.contains(active)) openerRef.current = active
  }, [folder])
  const close = () => {
    // Safari／WKWebView 點按鈕不會把焦點給按鈕，焦點在 body 也算
    const active = document.activeElement
    const hadFocus = !active || active === document.body || (ref.current?.contains(active) ?? false)
    const opener = openerRef.current
    useNoteListStore.getState().hide()
    if (hadFocus) requestAnimationFrame(() => focusAfterNoteListClose(opener))
  }
  const notes = useVaultIndexStore(state => state.notes)
  const revision = useVaultIndexStore(state => state.revision)
  const changeLog = useVaultIndexStore(state => state.changeLog)
  const activeFilePath = useArticleStore(state => state.activeFilePath)
  const now = useNow()
  // 編輯區工具列「置頂」的筆記排最上面（stores/note-marks，每個工作區一份）。
  const workspaceKey = noteMarksWorkspaceKey(useSettingStore(state => state.workspacePath))
  const pinned = useNoteMarksStore(state => selectWorkspaceMarks(state, 'pinned', workspaceKey))
  useEffect(() => { void useNoteMarksStore.getState().load() }, [])
  const snapshotRef = useRef<NoteListSnapshot | null>(null)
  const allItems = useMemo(() => {
    const snapshot = nextNoteList(snapshotRef.current, { notes, revision, changeLog, folder, pinned })
    snapshotRef.current = snapshot
    return snapshot.items
  }, [notes, revision, changeLog, folder, pinned])
  // ALMNC-120.9：專案資料夾（30 Projects 等）上方有「進行中 · 有提案 · 已封存」篩選分頁，依專案筆記的 frontmatter 分類。
  const projectsFolder = isProjectsFolder(folder)
  const [projectFilter, setProjectFilter] = useState<ProjectFilter>('active')
  const decisions = useDecisions()
  const pendingPaths = useMemo(() => projectsFolder ? pendingProposalNotePaths(decisions) : null, [projectsFolder, decisions])
  const projectGroups = useMemo(
    () => pendingPaths ? filterProjectNotes(allItems, path => notes.get(path)?.frontmatter, pendingPaths) : null,
    [allItems, notes, pendingPaths],
  )
  const items = projectGroups ? projectGroups.lists[projectFilter] : allItems
  // ALMNC-43.12：根目錄標題與根目錄筆記的位置都用筆記庫名稱（和側欄檔案樹標題同一個）。
  const vaultName = useVaultName()
  const title = folder ? folderName(folder) : vaultName

  const selectionMode = selecting && !isMobile
  const selectedItems = selectionMode && picked.size ? items.filter(item => picked.has(item.path)) : []
  function spread() {
    if (!selectedItems.length) return
    useWorkbenchStore.getState().openDesk(selectedItems.map(({ path, title }) => ({ id: path, path, title, kind: 'note', text: '' })))
    useDecideStore.getState().show()
  }

  return (
    <aside
      data-focus-hide
      ref={ref}
      aria-label={t('noteList.label', { folder: title })}
      className="relative flex h-full shrink-0 flex-col border-r border-line-soft bg-list"
      style={{ width }}
      data-note-list
      onKeyDown={event => {
        if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return
        event.preventDefault()
        if (selectionMode) {
          setSelecting(false)
          setPicked(new Set())
          selectButton.current?.focus()
        } else {
          close()
        }
      }}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t('noteList.resize')}
        aria-valuemin={NOTE_LIST_MIN_WIDTH}
        aria-valuemax={NOTE_LIST_MAX_WIDTH}
        aria-valuenow={width}
        tabIndex={0}
        data-note-list-resize
        className="absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize touch-none outline-none after:absolute after:inset-y-0 after:left-1/2 after:w-px after:-translate-x-1/2 after:transition-colors hover:after:bg-muted-foreground/50 focus-visible:after:bg-ring active:after:bg-muted-foreground/70"
        {...handleProps}
      />
      {/* ALMNC-120 S4：欄頭 48、標題 15／600、計數 12 tabular 靠右；標題與列文字同在 x=16 */}
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line-soft pr-3 pl-4">
        <h2 className="min-w-0 flex-1 truncate text-ui-emphasis font-semibold text-ink" title={folder || title}>{title}</h2>
        <span className="min-w-6 shrink-0 text-right text-xs tabular-nums text-muted-ink" aria-label={t('count', { count: items.length })}>{items.length}</span>
        {!isMobile && items.length > 0 && (
          <button ref={selectButton} type="button" aria-pressed={selectionMode} data-testid="note-list-select" onClick={() => {
            setSelecting(!selecting)
            setPicked(new Set())
          }} className={cn(SIDEBAR_ROW, 'shrink-0 px-2 text-xs text-muted-ink')}>
            {t('noteList.select')}
          </button>
        )}
        <button
          type="button"
          aria-label={t('noteList.close')}
          title={t('noteList.close')}
          aria-keyshortcuts="Escape"
          onClick={close}
          data-testid="note-list-close"
          className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-(--r-ctl) text-muted-ink outline-none hover:bg-hover hover:text-ink focus-visible:ring-1 focus-visible:ring-ink/60"
        >
          <X className="size-4" aria-hidden />
        </button>
      </header>
      {projectGroups && (
        <div className="flex shrink-0 items-center border-b border-line-soft px-4 py-2" data-testid="project-filter">
          <Segmented
            label={t('noteList.projectFilter.label')}
            value={projectFilter}
            onChange={setProjectFilter}
            items={PROJECT_FILTERS.map(value => ({
              value,
              label: <>{t(`noteList.projectFilter.${value}`)}<span className="text-muted-ink">{projectGroups.counts[value]}</span></>,
            }))}
          />
        </div>
      )}
      {selectionMode && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line-soft py-1 pr-3 pl-4">
          <span className="text-xs tabular-nums text-muted-ink" role="status">{t('noteList.selected', { count: selectedItems.length })}</span>
          <button type="button" data-testid="note-list-spread" onClick={spread} disabled={!selectedItems.length}
            className={cn(SIDEBAR_ROW, 'px-2 text-xs text-ink disabled:opacity-50')}>
            {t('noteList.spread')}
          </button>
        </div>
      )}
      {items.length === 0 ? (
        // Fork（almanac ALMNC-56.6，V12）：共用的 V3 空狀態（靠左、13 px）。
        <EmptyState icon={FileText} text={projectGroups ? t(`noteList.projectFilter.empty.${projectFilter}`) : t('noteList.empty')} className="px-4 py-4" />
      ) : (
        <VirtualNoteRows items={items} activeFilePath={activeFilePath} now={now} locale={locale} vaultName={vaultName}
          picked={selectionMode ? picked : undefined} togglePick={togglePick} />
      )}
    </aside>
  )
}

/** 列高的估計值（兩行字＋上下 8 px＋列距 2 px）；實際高度由 measureElement 量。 */
const ROW_ESTIMATE_PX = 56
/** ALMNC-120 S4：捲動區 padding 0／8（上 0、下 8），列 padding 8，文字左緣 8＋8＝16＝欄頭左緣。 */
const LIST_PADDING_START_PX = 0
const LIST_PADDING_END_PX = 8

function VirtualNoteRows({ items, activeFilePath, now, locale, vaultName, picked, togglePick }: {
  items: readonly NoteListItem[]
  activeFilePath: string
  now: number
  locale: string
  vaultName: string
  picked?: ReadonlySet<string>
  togglePick: (path: string) => void
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_ESTIMATE_PX,
    getItemKey: index => items[index]?.path ?? index,
    overscan: 8,
    paddingStart: LIST_PADDING_START_PX,
    paddingEnd: LIST_PADDING_END_PX,
  })
  return (
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-2">
      <ul className="relative" role="list" style={{ height: `${virtualizer.getTotalSize()}px` }}>
        {virtualizer.getVirtualItems().map(row => {
          const item = items[row.index]
          if (!item) return null
          return (
            <li
              key={row.key}
              ref={virtualizer.measureElement}
              data-index={row.index}
              aria-setsize={items.length}
              aria-posinset={row.index + 1}
              className="absolute top-0 left-0 w-full pb-0.5"
              style={{ transform: `translateY(${row.start}px)` }}
            >
              <NoteListRow
                item={item}
                checked={picked?.has(item.path)}
                togglePick={togglePick}
                selected={item.path === activeFilePath}
                meta={[item.folder || vaultName, relativeTimeLabel(item.mtime, now, locale)].filter(Boolean).join(' · ')}
              />
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** 一列筆記。props 沒變就不重繪：自動存檔時只有變動的那一則會重畫。 */
const NoteListRow = memo(function NoteListRow({ item, selected, meta, checked, togglePick }: {
  item: NoteListItem
  selected: boolean
  meta: string
  checked?: boolean
  togglePick: (path: string) => void
}) {
  if (checked !== undefined) {
    return (
      <label className={cn(SIDEBAR_ROW, 'flex w-full gap-2 p-2 text-ink', checked && 'bg-active')}>
        <input type="checkbox" checked={checked} onChange={() => togglePick(item.path)} aria-label={item.title} />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-ui-compact font-medium" title={item.title}>{item.title}</span>
          <span className="truncate text-xs leading-4 text-muted-ink" title={item.folder || undefined}>{meta}</span>
        </span>
      </label>
    )
  }
  return (
    <button
      type="button"
      aria-current={selected ? 'true' : undefined}
      onClick={() => { if (!selected) void useArticleStore.getState().setActiveFilePath(item.path) }}
      className={cn(SIDEBAR_ROW, 'flex w-full flex-col items-stretch gap-0.5 p-2 text-left text-ink', selected && ['bg-active', SELECTED_RAISED])}
    >
      <span className="truncate text-ui-compact font-medium" title={item.title}>{item.title}</span>
      <span className="truncate text-xs leading-4 text-muted-ink" title={item.folder || undefined}>{meta}</span>
    </button>
  )
})
