'use client'

// Fork（almanac ALMNC-113.1）：V3 主導覽第一頁「總覽」（2026-12-01 定，取代原本三欄的「今天」頁）。
// 不綁單一日期，以「現在該做什麼」為主。一欄由上到下：
//   小字日期＋招呼語＋一句說明 → 行程 → 今日誌整理（ALMNC-113.2：指揮官整理的 3～5 條）→ 任務 → 狀態三格
// 底部「記／問」輸入列固定。沒有「總覽」大標、日期列、專注模式、06–24 時間軸（Timeline、DateStrip 留給計畫頁日檢視）。
// 掛在首頁覆蓋層（home store）上：v3 時 HomeScreen 顯示這個畫面，classic 時維持原首頁。
// 資料組裝在 lib/overview/overview.ts（純函式）；勾選任務沿用今日頁的 use-today-actions，提案的接受／放棄沿用工作台。
import { useEffect, useId, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Check, ChevronRight, Lock, RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { EmptyState } from '@/components/v3/empty-state'
import { SectionLabel } from '@/components/v3/section-label'
import { agentDisplayName } from '@/lib/agents/display'
import { toDateKey } from '@/lib/daily/format'
import { openDailyNote } from '@/lib/daily/open-daily-note'
import { useDateFormats } from '@/lib/date-format'
import { useDecisions } from '@/lib/decide/use-decisions'
import {
  formatGreeting, formatOverviewSummary, type OverviewTaskGroup, type OverviewTaskRow, type ScheduleRow, type Translate,
} from '@/lib/overview/overview'
import { isDigestStale, journalBody, lastParagraphs } from '@/lib/overview/journal-digest'
import useJournalDigestStore from '@/lib/overview/journal-digest-store'
import { useWeekOverlay } from '@/lib/week/overlay'
import { openWorkbench } from '@/lib/workbench/open'
import useHomeStore from '@/stores/home'
import useThreadsStore from '@/stores/threads'
import { useDecideActions } from '../decide/decide-parts'
import { PageSurface } from '../page-ui'
import { UiSlot } from '../ui-slots/ui-slot'
import { useTodayActions } from '../today/use-today-actions'
import { TodayComposer } from './composer'
import { useDigestLabels } from './journal-digest-service'
import { useOverviewData, type OverviewData } from './use-overview-data'
import { ArtifactReviewSection } from './artifact-review-section'

const LINK = 'inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-(--r-kbd) text-ui-compact font-normal text-muted-ink outline-none hover:text-ink focus-visible:ring-1 focus-visible:ring-ring/65'
const BOX = 'rounded-(--r-md) border border-line bg-bg'

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function clock(ms: number): string {
  const d = new Date(ms)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 區塊標題＋右側連結或數字；區塊的讀屏名稱就是標題。 */
function Section({ title, trailing, children }: { title: string, trailing?: ReactNode, children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <SectionLabel trailing={trailing}>
        <h2 id={id}>{title}</h2>
      </SectionLabel>
      {children}
    </section>
  )
}

function MoreLink({ label, onClick }: { label: string, onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={LINK}>
      {label}<ChevronRight className="size-4" aria-hidden />
    </button>
  )
}

function openCalendar() {
  useWeekOverlay.getState().show()
}

// ---------- 開頭 ----------

function Greeting({ data }: { data: OverviewData }) {
  const t = useTranslations('todayV3') as unknown as Translate
  const dates = useDateFormats()
  const { now, userName, summary } = data
  return (
    <header className="flex flex-col gap-1">
      <p className="text-xs text-muted-ink tabular-nums">{t('dateLabel', { date: dates.full(now), week: dates.week(now) })}</p>
      <h1 className="truncate text-2xl leading-8 font-semibold tracking-tight text-ink">{formatGreeting(t, now, userName)}</h1>
      <p className="text-ui-emphasis leading-6 text-muted-ink tabular-nums" data-testid="overview-summary">{formatOverviewSummary(t, summary)}</p>
    </header>
  )
}

// ---------- 行程 ----------

function ScheduleTime({ row }: { row: ScheduleRow }) {
  const t = useTranslations('todayV3')
  const dates = useDateFormats()
  if (row.kind === 'allDay') return <>{t('timeline.allDay')}</>
  const time = row.end ? `${clock(row.start)}–${clock(row.end)}` : clock(row.start)
  if (row.dayOffset === 0) return <>{time}</>
  const day = row.dayOffset === 1 ? t('schedule.tomorrow') : dates.short(new Date(row.start))
  return <>{day} {clock(row.start)}</>
}

function ScheduleItem({ row, busy, onAccept, onReject }: { row: ScheduleRow, busy: boolean, onAccept: () => void, onReject: () => void }) {
  const t = useTranslations('todayV3')
  const proposal = row.kind === 'proposal'
  const kindLabel = proposal ? t('timeline.proposal')
    : row.kind === 'calendar' || row.kind === 'allDay' ? t('schedule.calendar')
      : row.kind === 'task' ? t('timeline.task') : t('timeline.anchor')
  return (
    <li
      className={cn('flex min-h-11 items-center gap-3 px-3 py-2', proposal && 'm-2 rounded-(--r) border border-dashed border-faint')}
      data-kind={row.kind}
    >
      <span className="w-24 shrink-0 font-mono text-ui-numeric text-muted-ink tabular-nums"><ScheduleTime row={row} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-ink">{row.title}</span>
        <span className="flex items-center gap-1 text-xs text-muted-ink">
          {(row.kind === 'calendar' || row.kind === 'allDay') && <Lock className="size-4" aria-hidden />}
          {kindLabel}
        </span>
      </span>
      {proposal && (
        // Fork（almanac ALMNC-56.4，A05）：按鈕至少 24px 高、間距 8px（WCAG 2.5.8）；讀屏名稱帶上提案標題。
        <span className="flex shrink-0 gap-2">
          <button type="button" disabled={busy} onClick={onAccept} aria-label={t('timeline.namedAction', { action: t('timeline.accept'), title: row.title })} className="min-h-6 cursor-pointer rounded-(--r) bg-invert px-2 text-ui-compact font-medium text-invert-ink outline-none hover:bg-invert/85 focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50">{t('timeline.accept')}</button>
          <button type="button" disabled={busy} onClick={onReject} aria-label={t('timeline.namedAction', { action: t('timeline.reject'), title: row.title })} className="min-h-6 cursor-pointer rounded-(--r) border border-line px-2 text-ui-compact text-muted-ink outline-none hover:bg-hover hover:text-ink focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50">{t('timeline.reject')}</button>
        </span>
      )}
    </li>
  )
}

function NowLine({ now }: { now: Date }) {
  const t = useTranslations('todayV3.timeline')
  return (
    <li className="flex items-center gap-3 px-3 py-1" data-testid="overview-now">
      <span className="w-24 shrink-0 font-mono text-ui-numeric font-semibold text-ink tabular-nums">{clock(now.getTime())} {t('now')}</span>
      <span className="h-0 flex-1 border-t border-ink" aria-hidden />
    </li>
  )
}

function Schedule({ data }: { data: OverviewData }) {
  const t = useTranslations('todayV3')
  const decisions = useDecisions()
  const decide = useDecideActions()
  const { rows, nowIndex } = data.schedule
  const noAccess = data.calendarAccess === 'denied' || data.calendarAccess === 'restricted'
  const act = (key: string, accept: boolean) => {
    const item = decisions.find(decision => decision.key === key)
    if (!item) return
    void (accept ? decide.accept(item) : decide.reject(item))
  }
  const items: ReactNode[] = rows.map(row => (
    <ScheduleItem key={row.key} row={row} busy={decide.busy === row.key} onAccept={() => act(row.key, true)} onReject={() => act(row.key, false)} />
  ))
  items.splice(nowIndex, 0, <NowLine key="now" now={data.now} />)
  return (
    <Section title={t('schedule.label')} trailing={<MoreLink label={t('schedule.openCalendar')} onClick={openCalendar} />}>
      <div className={BOX}>
        <ul aria-label={t('schedule.label')} className="divide-y divide-line-soft">{items}</ul>
        {(noAccess || data.schedule.remainingToday === 0) && (
          <EmptyState className="border-t border-line-soft px-3 py-3" text={t(noAccess ? 'timeline.noAccess' : 'schedule.empty')} />
        )}
      </div>
    </Section>
  )
}

// ---------- 今日誌整理（ALMNC-113.2） ----------

type TodayActions = ReturnType<typeof useTodayActions>

const SMALL_BUTTON = 'inline-flex min-h-6 shrink-0 cursor-pointer items-center gap-1 rounded-(--r) border border-line px-2 text-ui-compact text-muted-ink outline-none hover:bg-hover hover:text-ink focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-default disabled:opacity-50'

function DigestGroup({ title, items }: { title: string, items: readonly string[] }) {
  const id = useId()
  if (!items.length) return null
  return (
    <div className="flex flex-col gap-1">
      <h3 id={id} className="text-xs text-muted-ink">{title}</h3>
      <ul aria-labelledby={id} className="flex flex-col gap-1">
        {items.map(item => (
          <li key={item} className="flex gap-2 text-sm leading-6 text-ink">
            <span className="mt-3 size-1 shrink-0 rounded-full bg-faint" aria-hidden />
            <span className="min-w-0">{item}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Digest({ data, openNote }: { data: OverviewData, openNote: TodayActions['openNote'] }) {
  const t = useTranslations('todayV3.digest')
  const roles = useTranslations('agents.roles')
  const hide = useHomeStore(state => state.hide)
  const labels = useDigestLabels()
  const date = toDateKey(data.now)
  const load = useJournalDigestStore(state => state.load)
  const stored = useJournalDigestStore(state => state.entry)
  const running = useJournalDigestStore(state => state.running)
  const refresh = useJournalDigestStore(state => state.refresh)
  // 打開總覽只讀本機快取，不重跑
  useEffect(() => { load(data.workspace, date) }, [load, data.workspace, date])
  const entry = stored && stored.date === date && stored.path === data.todayPath ? stored : null
  const hasJournal = Boolean(journalBody(data.journalContent))

  const refreshButton = (
    <button type="button" disabled={running} onClick={() => void refresh({ labels })} className={SMALL_BUTTON}>
      <RefreshCw className={cn('size-4', running && 'animate-spin')} aria-hidden />{t(running ? 'refreshing' : 'refresh')}
    </button>
  )

  let body: ReactNode
  if (!hasJournal) {
    body = (
      <EmptyState
        text={t('empty')}
        action={(
          <button type="button" onClick={() => { hide(); void openDailyNote(data.now) }} className={cn(LINK, 'text-ink')}>
            {t('start')}<ChevronRight className="size-4" aria-hidden />
          </button>
        )}
      />
    )
  } else if (entry?.kind === 'ok') {
    const who = entry.commander ? agentDisplayName({ name: entry.commander, role: 'commander' }, roles) : roles('commander')
    body = (
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="text-ui-compact text-muted-ink tabular-nums">{t('by', { who, time: clock(entry.at) })}</p>
          {isDigestStale(entry, data.journalContent) && (
            <span className="rounded-(--r-kbd) bg-hover px-1.5 text-ui-compact font-medium text-ink">{t('stale')}</span>
          )}
          <span className="ml-auto">{refreshButton}</span>
        </div>
        <DigestGroup title={t('happened')} items={entry.happened} />
        <DigestGroup title={t('pending')} items={entry.pending} />
      </div>
    )
  } else {
    const reason = entry?.kind === 'error' ? entry.reason : 'notYet'
    body = (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="min-w-0 flex-1 text-xs text-muted-ink">{t(`fallback.${reason}`)}</p>
          {refreshButton}
        </div>
        <ul aria-label={t('original')} className="flex flex-col gap-2">
          {lastParagraphs(data.journalContent).map((paragraph, index) => (
            <li key={index} className="text-sm leading-6 whitespace-pre-line text-ink">{paragraph}</li>
          ))}
        </ul>
      </div>
    )
  }

  return (
    <Section title={t('label')} trailing={<MoreLink label={t('open')} onClick={() => { hide(); openNote(data.todayPath) }} />}>
      <div className={cn(BOX, 'px-3 py-3')} aria-busy={running}>
        {body}
      </div>
    </Section>
  )
}

// ---------- 任務 ----------
// ALMNC-129：改編 21st Task List（skovhm／uaiblocks）的 compact 配置。
// https://21st.dev/@skovhm/components/task-list
// 保留實際任務的 checkbox 與日期，不套用範例的 active 狀態或動畫。

function TaskItem({ item, busy, onToggle }: { item: OverviewTaskRow, busy: boolean, onToggle: (item: OverviewTaskRow) => void }) {
  const t = useTranslations('todayV3.todo')
  const dates = useDateFormats()
  const meta = item.meta
  const metaText = meta.kind === 'overdue' ? t('overdue', { days: meta.days })
    : meta.kind === 'time' ? meta.time
      : meta.kind === 'date' ? dates.short(new Date(`${meta.date}T00:00:00`)) : ''
  return (
    <li className="border-b border-line-soft last:border-b-0">
      <button
        type="button"
        role="checkbox"
        aria-checked={item.done}
        aria-label={t(item.done ? 'uncheck' : 'check', { title: item.title })}
        disabled={busy}
        onClick={() => onToggle(item)}
        className="grid min-h-12 w-full min-w-0 cursor-pointer grid-cols-[20px_minmax(0,1fr)] items-center gap-x-3 gap-y-1 px-3 py-2 text-left transition-colors duration-100 outline-none hover:bg-hover focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring/65 disabled:opacity-60 motion-reduce:transition-none @min-[360px]:grid-cols-[20px_minmax(0,1fr)_auto]"
      >
        <span aria-hidden className={cn('grid size-5 shrink-0 place-items-center rounded-full border transition-colors duration-100 motion-reduce:transition-none', item.done ? 'border-transparent bg-brand/10 text-brand' : 'border-dashed border-faint')}>
          {item.done && <Check className="size-3" strokeWidth={2.5} aria-hidden />}
        </span>
        <span className="min-w-0">
          <span className={cn('block text-ui-compact font-medium leading-5 wrap-anywhere', item.done ? 'text-muted-ink line-through' : 'text-ink')}>{item.title}</span>
          <span className="block truncate text-ui-meta leading-4 text-muted-ink" title={item.task.path}>{item.task.path.replace(/\.md$/i, '')}</span>
        </span>
        {metaText && <span className={cn('col-start-2 w-fit max-w-full rounded-(--r-sm) bg-hover px-1.5 py-0.5 text-muted-ink tabular-nums wrap-anywhere @min-[360px]:col-start-3 @min-[360px]:row-start-1 @min-[360px]:text-right', meta.kind === 'time' ? 'font-mono text-ui-numeric' : 'text-ui-meta', meta.kind === 'overdue' && 'font-medium text-ink')}>{metaText}</span>}
      </button>
    </li>
  )
}

function TaskGroup({ group, busy, onToggle }: { group: OverviewTaskGroup, busy: ReadonlySet<string>, onToggle: (item: OverviewTaskRow) => void }) {
  const t = useTranslations('todayV3.tasks')
  const id = useId()
  return (
    <div>
      <h3 id={id} className="px-3 pt-2 pb-1 text-xs text-muted-ink">{t(group.id)}</h3>
      <ul aria-labelledby={id} className="@container m-0 list-none p-0">
        {group.items.map(item => <TaskItem key={item.key} item={item} busy={busy.has(item.key)} onToggle={onToggle} />)}
      </ul>
    </div>
  )
}

function Tasks({ data, busy, toggleTask }: { data: OverviewData, busy: TodayActions['busy'], toggleTask: TodayActions['toggleTask'] }) {
  const t = useTranslations('todayV3.tasks')
  const { groups, hidden, doneToday, todayTotal } = data.taskView
  const onToggle = (item: OverviewTaskRow) => toggleTask(item.task, !item.done)
  return (
    <Section title={t('label')} trailing={<span className="text-ui-compact font-normal text-muted-ink tabular-nums">{t('progress', { done: doneToday, total: todayTotal })}</span>}>
      <div className={cn(BOX, 'divide-y divide-line-soft pb-1')}>
        {groups.length === 0 && <EmptyState className="px-3 pt-3 pb-2" text={t('empty')} />}
        {groups.map(group => <TaskGroup key={group.id} group={group} busy={busy} onToggle={onToggle} />)}
        {hidden > 0 && (
          <div className="flex justify-end px-3 pt-2">
            <MoreLink label={t('more', { count: hidden })} onClick={openCalendar} />
          </div>
        )}
      </div>
    </Section>
  )
}

// ---------- 狀態 ----------

function Stat({ label, value, detail, emphasis, onClick }: { label: string, value: number, detail: string, emphasis?: boolean, onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(BOX, 'flex min-w-0 cursor-pointer flex-col items-start gap-1 p-3 text-left outline-none hover:bg-hover focus-visible:ring-1 focus-visible:ring-ring/65')}
    >
      <span className="text-ui-compact text-muted-ink">{label}</span>
      <span className="text-2xl leading-8 font-semibold tracking-tight text-ink tabular-nums">{value}</span>
      <span className={cn('flex items-center gap-1 text-ui-compact', emphasis ? 'font-semibold text-ink' : 'text-muted-ink')}>
        {detail}<ChevronRight className="size-4 text-muted-ink" aria-hidden />
      </span>
    </button>
  )
}

/** Fork（almanac ALMNC-115）：從總覽點「進行中專案」一定看到依專案分組，即使之前切到「最近」；其他入口不改使用者選的分組。 */
export function openProjectGroups() {
  const threads = useThreadsStore.getState()
  threads.setMode('project')
  threads.show()
}

function Status({ data }: { data: OverviewData }) {
  const t = useTranslations('todayV3.status')
  const { workbench, sources, projects } = data.status
  return (
    <Section title={t('label')}>
      <div className="grid grid-cols-3 gap-3">
        <Stat label={t('workbench')} value={workbench} detail={t('workbenchDetail')} onClick={() => openWorkbench('review')} />
        <Stat label={t('sources')} value={sources} detail={t('sourcesDetail')} onClick={() => openWorkbench('sources')} />
        <Stat
          label={t('projects')}
          value={projects.active}
          detail={projects.stale > 0 ? t('projectsStale', { count: projects.stale }) : t('projectsFresh')}
          emphasis={projects.stale > 0}
          onClick={openProjectGroups}
        />
      </div>
    </Section>
  )
}

export function TodayV3Screen() {
  const t = useTranslations('todayV3')
  const hide = useHomeStore(state => state.hide)
  const data = useOverviewData()
  const { busy, toggleTask, openNote } = useTodayActions({ now: data.now, tasks: data.tasks })
  return (
    <PageSurface label={t('title')} onDismiss={hide}>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-8 pb-32" data-testid="overview">
        <div className="mx-auto flex w-full max-w-ui-reading flex-col gap-6">
          <Greeting data={data} />
          <Schedule data={data} />
          <Digest data={data} openNote={openNote} />
          <Tasks data={data} busy={busy} toggleTask={toggleTask} />
          <Status data={data} />
          {/* Fork（almanac ALMNC-121）：Artifact Server 的審閱清單；沒設定時不畫。 */}
          <ArtifactReviewSection />
          {/* Fork（almanac ALMNC-110.1）：可自訂區塊，實驗旗標關閉時不畫。 */}
          <UiSlot id="overview-below-status" />
        </div>
      </div>
      <TodayComposer />
    </PageSurface>
  )
}
