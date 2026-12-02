// Fork（almanac ALMNC-20）：v5 側欄（方案 B）的導覽資料組裝。純函式，不碰 store 與畫面，方便測試。
// 六個導覽項、各項右側的數字、哪個導覽項該亮、代理人區的列與執行中人數。
import { SINGLE_ROLES, type AgentRole } from '@/lib/agents/settings'

export const NAV_KEYS = ['overview', 'workbench', 'calendar', 'journal', 'todos', 'knowledge'] as const
export type NavKey = typeof NAV_KEYS[number]

export const COLLECT_TABS = ['collect', 'inbox'] as const
export type CollectTab = typeof COLLECT_TABS[number]
// Fork（almanac ALMNC-54.23 → 119.6）：「領域」分頁已移到主導覽「知識」頁，整理分頁只留工具。
export const KNOWLEDGE_TABS = ['timeline', 'canvases', 'noteTags', 'prompts'] as const
export type KnowledgeTab = typeof KNOWLEDGE_TABS[number]

export type MainPage = Extract<NavKey, 'journal' | 'todos' | 'knowledge'>

export interface NavVisibility {
  home: boolean
  decide: boolean
  collect: boolean
  inbox: boolean
  week: boolean
  mainPage: MainPage | null
}

/** 目前開著的全頁覆蓋層屬於哪個導覽項；都沒開（在工作區看筆記）就是 null。 */
export function activeNavKey(visibility: NavVisibility): NavKey | null {
  if (visibility.home) return 'overview'
  if (visibility.decide || visibility.collect || visibility.inbox) return 'workbench'
  if (visibility.week) return 'calendar'
  return visibility.mainPage
}

export interface NavRow {
  key: NavKey
  /** 右側的待處理數；0 不顯示。 */
  count: number
  active: boolean
}

export interface NavInput {
  /** 工作台審核分頁的件數（先放著的不算）。 */
  decideCount: number
  todoCount: number
  visibility: NavVisibility
}

export function buildNav(input: NavInput): NavRow[] {
  const active = activeNavKey(input.visibility)
  const counts: Partial<Record<NavKey, number>> = {
    workbench: input.decideCount,
    todos: input.todoCount,
  }
  return NAV_KEYS.map(key => ({
    key,
    count: Math.max(0, Math.floor(counts[key] ?? 0)),
    active: key === active,
  }))
}

export interface AgentSource {
  id: string
  name: string
  role: AgentRole
  /** 專家負責的領域，顯示成「領域＋專家」。 */
  domain?: string
  enabled: boolean
}

export interface AgentTaskSource {
  kind: string
  status: string
}

export interface AgentRow extends AgentSource {
  running: boolean
}

const ROSTER_ORDER: readonly AgentRole[] = [...SINGLE_ROLES, 'expert']
const RUNNING_STATUSES = new Set(['queued', 'running'])

/** 設定裡的每位代理人一列；有 queued／running 任務（kind 為 agent:<id>）的算執行中，停用的不算。 */
export function buildAgentRows(agents: readonly AgentSource[], tasks: readonly AgentTaskSource[]): AgentRow[] {
  const busy = new Set<string>()
  for (const task of tasks) {
    if (task.kind.startsWith('agent:') && RUNNING_STATUSES.has(task.status)) busy.add(task.kind.slice('agent:'.length))
  }
  return [...agents]
    .sort((a, b) => ROSTER_ORDER.indexOf(a.role) - ROSTER_ORDER.indexOf(b.role))
    .map(agent => ({ ...agent, running: agent.enabled && busy.has(agent.id) }))
}

export function runningAgentCount(rows: readonly AgentRow[]): number {
  return rows.filter(row => row.running).length
}
