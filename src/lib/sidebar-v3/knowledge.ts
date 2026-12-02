// Fork（almanac ALMNC-20）：整理工具（原「知識」頁→整理頁）的目前分頁，以及分頁清單的組裝。
// Fork（almanac ALMNC-119.6）：整理不再是獨立的全頁覆蓋層，而是工作台的第三個分頁（審核｜資料源｜整理）；
// 這裡只記整理分頁裡選中的工具，打開時交給工作台（openWorkbench('organize')）。只在 v3 開得起來。
import { create } from 'zustand'
import { isUiV3 } from '@/lib/fork-ui'
import { openWorkbench } from '@/lib/workbench/open'
import { KNOWLEDGE_TABS } from './nav'
import { PROMPT_LIBRARY_ENABLED } from '@/lib/prompt-library/feature'

/** 內建分頁 id（prompts 是獨立的提示詞庫頁）、大綱 id；外掛視圖用 `<pluginId>:<viewId>`。 */
export const KNOWLEDGE_OUTLINE_TAB = 'outline'
export const KNOWLEDGE_PROMPTS_TAB = 'prompts'

export interface KnowledgeTabItem {
  id: string
  kind: 'builtin' | 'outline' | 'plugin'
  /** 內建與大綱由畫面端翻譯；外掛用外掛自己的標題。 */
  title?: string
}

export interface PluginTabSource {
  id: string
  title: string
}

/**
 * 整理分頁的工具：Timeline、Canvas、Tags、Prompts，加上
 * 設定把大綱放在左側欄時的 Outline，以及外掛註冊在左側欄的每個視圖（沒有外掛就沒有）。
 */
export function buildKnowledgeTabs(input: { outlineInSidebar: boolean, pluginTabs: readonly PluginTabSource[] }): KnowledgeTabItem[] {
  // ALMNC-81：提示詞功能關閉時不列「提示詞」頁籤
  const tabs: KnowledgeTabItem[] = KNOWLEDGE_TABS
    .filter(id => PROMPT_LIBRARY_ENABLED || id !== 'prompts')
    .map(id => ({ id, kind: 'builtin' as const }))
  if (input.outlineInSidebar) tabs.push({ id: KNOWLEDGE_OUTLINE_TAB, kind: 'outline' })
  for (const plugin of input.pluginTabs) tabs.push({ id: plugin.id, kind: 'plugin', title: plugin.title })
  return tabs
}

/** 目前分頁已不存在（外掛被停用、大綱改放別處）時退回第一個分頁。 */
export function resolveKnowledgeTab(tab: string, tabs: readonly KnowledgeTabItem[]): string {
  return tabs.some(item => item.id === tab && item.id !== KNOWLEDGE_PROMPTS_TAB) ? tab : tabs[0].id
}

interface OrganizeTools {
  /** 整理分頁裡選中的工具（內建 id、大綱或 `<pluginId>:<viewId>`）。 */
  tab: string
  /** 打開工作台的整理分頁；帶 tab 就切到那個工具，不帶就停在上次的工具。 */
  show: (tab?: string) => void
}

export const useOrganizeTools = create<OrganizeTools>((set) => ({
  tab: 'timeline',
  show: (tab) => {
    if (!isUiV3()) return
    if (tab) set({ tab })
    openWorkbench('organize')
  },
}))
