import { create } from 'zustand'
import { PROMPT_LIBRARY_ENABLED } from '@/lib/prompt-library/feature'

export type BuiltinSettingSection =
  | 'about'
  | 'general'
  | 'partners'
  | 'record'
  | 'daily'
  | 'editor'
  | 'canvas'
  | 'sync'
  | 'backup'
  | 'trash'
  | 'imageHosting'
  | 'ai'
  | 'webSearch'
  | 'rag'
  | 'mcp'
  | 'skills'
  | 'plugins'
  | 'prompt'
  | 'memories'
  | 'template'
  | 'file'
  | 'shortcuts'
  | 'imageMethod'
  | 'audio'
  | 'eink'
  | 'artifactServer'

export type PluginSettingSection = `plugin:${string}`
export type SettingSection = BuiltinSettingSection | PluginSettingSection

export function isPluginSettingSection(section: string): section is PluginSettingSection {
  return section.startsWith('plugin:') && section.length > 'plugin:'.length
}

export const settingSections: SettingSection[] = [
  'about',
  'general',
  'record',
  'daily',
  'editor',
  'canvas',
  'shortcuts',
  'imageMethod',
  'audio',
  'partners',
  'ai',
  'webSearch',
  'rag',
  'memories',
  'prompt',
  'mcp',
  'skills',
  'plugins',
  'template',
  'sync',
  'backup',
  'trash',
  'imageHosting',
  'file',
  'eink',
  'artifactServer',
]

/**
 * Fork（almanac ALMNC-83）：不列出的分頁（資料保留）。ALMNC-111.9 移除 Classic 後一律不列。
 * memories（ALMNC-83.2）：對話 agent 的記憶併進夥伴分頁的 Agent 設定區。
 * record、template（ALMNC-83.4）：舊版記錄與「記錄整理成筆記」範本，改走新增資料源。
 */
const retiredSettingSections: readonly BuiltinSettingSection[] = ['memories', 'record', 'template']

/**
 * Fork（almanac ALMNC-83）：功能關閉、不列出的分頁（資料保留）。
 * prompt（ALMNC-83.3）：對話角色與 Agent 自訂指引跟著提示詞開關（ALMNC-81）關閉。
 */
export const disabledSettingSections: readonly BuiltinSettingSection[] = [
  ...(PROMPT_LIBRARY_ENABLED ? [] : ['prompt' as const]),
]

/** 這個分頁是否列在設定選單。外掛分頁另外判斷，這裡一律回 true。 */
export function isSettingSectionVisible(section: string): boolean {
  if ((disabledSettingSections as readonly string[]).includes(section)) return false
  return !(retiredSettingSections as readonly string[]).includes(section)
}

/**
 * 看不到 section 時要改停的分頁（例如舊連結指到已不列的分頁）；section 本來就看得到時原樣回傳。
 * 記憶管理併進夥伴分頁（ALMNC-83.2），其他一律回一般。
 */
export function fallbackSettingSection(section: BuiltinSettingSection): BuiltinSettingSection {
  if (isSettingSectionVisible(section)) return section
  if (section === 'memories' && isSettingSectionVisible('partners')) return 'partners'
  return 'general'
}

/** 對話 agent 的記憶在哪個分頁：夥伴分頁的 Agent 設定區（ALMNC-83.2）。 */
export function memorySettingSection(): BuiltinSettingSection {
  return fallbackSettingSection('memories')
}

/**
 * Fork（almanac ALMNC-83.1）：設定選單上分頁名稱的翻譯 key（相對 settings 命名空間）。
 * rag 頁只留語意檢索，叫「語意檢索」；「知識庫」是 GLOSSARY 避用詞。
 */
export function settingSectionTitleKey(section: BuiltinSettingSection): string {
  if (section === 'ai') return 'ai.menuTitle'
  if (section === 'rag') return 'rag.semanticTitle'
  return `${section}.title`
}

interface SettingsDialogState {
  open: boolean
  activeSection: SettingSection
  pluginDiscoveryRequest: { query: string; installPluginId?: string } | null
  openPluginDiscovery: (query: string) => void
  openPluginInstall: (pluginId: string) => void
  clearPluginDiscoveryRequest: () => void
  openSettings: (section?: SettingSection) => void
  closeSettings: () => void
  setActiveSection: (section: SettingSection) => void
}

export const useSettingsDialogStore = create<SettingsDialogState>((set) => ({
  open: false,
  activeSection: 'about',
  pluginDiscoveryRequest: null,
  openPluginDiscovery: (query) => set({
    open: true,
    activeSection: 'plugins',
    pluginDiscoveryRequest: { query },
  }),
  openPluginInstall: (pluginId) => set({
    open: true,
    activeSection: 'plugins',
    pluginDiscoveryRequest: { query: pluginId, installPluginId: pluginId },
  }),
  clearPluginDiscoveryRequest: () => set({ pluginDiscoveryRequest: null }),
  openSettings: (section) => set((state) => ({
    open: true,
    activeSection: section ?? state.activeSection,
  })),
  closeSettings: () => set({ open: false }),
  setActiveSection: (activeSection) => set({ activeSection }),
}))
