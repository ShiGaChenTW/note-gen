import {
  BotMessageSquare,
  LayoutTemplate,
  ScanText,
  Store,
  Drama,
  FolderOpen,
  DatabaseBackup,
  ArchiveRestore,
  ImageUp,
  FileCog,
  Book,
  KeyboardIcon,
  Volume2,
  Settings,
  Puzzle,
  Sparkles,
  PenTool,
  Brain,
  Globe2,
  Palette,
  Blocks,
  CalendarDays,
  TabletSmartphone,
  Users,
  Trash2,
  FileStack,
} from "lucide-react"
import type { ReactNode } from 'react'
import type { BuiltinSettingSection } from '@/stores/settings-dialog'

export type SettingNavigationGroup =
  | 'basic'
  | 'ai'
  | 'data'
  | 'extensions'

export type SettingNavigationItem =
  | {
      icon: ReactNode
      anchor: BuiltinSettingSection
      /** Fork（almanac ALMNC-45）：只在新介面（V3）顯示 */
      v3Only?: boolean
    }
  | {
      group: SettingNavigationGroup
    }

const baseConfig: SettingNavigationItem[] = [
  {
    group: 'basic',
  },
  {
    icon: <Store className="size-4" />,
    anchor: 'about',
  },
  {
    icon: <Settings className="size-4" />,
    anchor: 'general',
  },
  {
    icon: <PenTool className="size-4" />,
    anchor: 'record',
  },
  {
    icon: <CalendarDays className="size-4" />,
    anchor: 'daily',
  },
  {
    icon: <FileCog className="size-4" />,
    anchor: 'editor',
  },
  {
    icon: <Palette className="size-4" />,
    anchor: 'canvas',
  },
  {
    icon: <KeyboardIcon className="size-4" />,
    anchor: 'shortcuts',
  },
  {
    icon: <ScanText className="size-4" />,
    anchor: 'imageMethod',
  },
  {
    icon: <Volume2 className="size-4" />,
    anchor: 'audio',
  },
  {
    group: 'ai',
  },
  {
    // Fork（almanac ALMNC-83.5）：夥伴名單、Agent 設定區、調研與回顧、自動整理、自動接受（只在 V3）
    icon: <Users className="size-4" />,
    anchor: 'partners',
    v3Only: true,
  },
  {
    icon: <BotMessageSquare className="size-4" />,
    anchor: 'ai',
  },
  {
    icon: <Globe2 className="size-4" />,
    anchor: 'webSearch',
  },
  {
    icon: <Book className="size-4" />,
    anchor: 'rag',
  },
  {
    icon: <Brain className="size-4" />,
    anchor: 'memories',
  },
  {
    icon: <Drama className="size-4" />,
    anchor: 'prompt',
  },
  {
    icon: <Puzzle className="size-4" />,
    anchor: 'mcp',
  },
  {
    icon: <Sparkles className="size-4" />,
    anchor: 'skills',
  },
  {
    icon: <LayoutTemplate className="size-4" />,
    anchor: 'template',
  },
  {
    group: 'data',
  },
  {
    icon: <DatabaseBackup className="size-4" />,
    anchor: 'sync',
  },
  {
    icon: <ArchiveRestore className="size-4" />,
    anchor: 'backup',
  },
  {
    icon: <Trash2 className="size-4" />,
    anchor: 'trash',
  },
  {
    icon: <ImageUp className="size-4" />,
    anchor: 'imageHosting',
  },
  {
    icon: <FolderOpen className="size-4" />,
    anchor: 'file',
  },
  {
    group: 'extensions',
  },
  {
    icon: <TabletSmartphone className="size-4" />,
    anchor: 'eink',
    v3Only: true,
  },
  {
    icon: <FileStack className="size-4" />,
    anchor: 'artifactServer',
    v3Only: true,
  },
  {
    icon: <Blocks className="size-4" />,
    anchor: 'plugins',
  },
]

export default baseConfig

export type ModelType = 'chat' | 'image' | 'video' | 'tts' | 'stt' | 'embedding' | 'rerank';
export type ProxyMode = 'inherit' | 'direct' | 'custom';
export type ReasoningEffort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type WebSearchProvider = 'auto' | 'zhipu' | 'tavily' | 'brave' | 'exa' | 'keenable';
export type WebSearchApiProvider = Exclude<WebSearchProvider, 'auto'>;
export type WebSearchApiKeys = Partial<Record<WebSearchApiProvider, string>>;

export interface ModelConfig {
  id: string
  model: string
  modelType: ModelType
  temperature?: number
  topP?: number
  voice?: string
  enableStream?: boolean
  maxTokens?: number
  contextWindow?: number
  tokenLimitParam?: 'max_completion_tokens' | 'max_tokens'
  enableWebSearch?: boolean
  enableNativeWebSearch?: boolean
  enableThirdPartyWebSearch?: boolean
  enableBasicWebSearch?: boolean
  webSearchProvider?: WebSearchProvider
  webSearchApiKey?: string
  webSearchApiKeys?: WebSearchApiKeys
  webSearchProviderOrder?: WebSearchApiProvider[]
}

export interface AiConfig {
  key: string
  title: string
  apiKey?: string
  baseURL?: string
  templateKey?: string
  templateSource?: 'builtin' | 'remote' | 'custom'
  icon?: string
  apiKeyUrl?: string
  promotion?: string
  sponsored?: boolean
  customHeaders?: Record<string, string>
  proxyMode?: ProxyMode
  proxyURL?: string
  models?: ModelConfig[]
  // 保持向后兼容
  model?: string
  temperature?: number
  topP?: number
  modelType?: ModelType
  voice?: string
  speed?: number
  enableStream?: boolean
  maxTokens?: number
  contextWindow?: number
  tokenLimitParam?: 'max_completion_tokens' | 'max_tokens'
  // Runtime-only override captured when sending a chat turn.
  reasoningEffort?: ReasoningEffort
  enableWebSearch?: boolean
  enableNativeWebSearch?: boolean
  enableThirdPartyWebSearch?: boolean
  enableBasicWebSearch?: boolean
  webSearchProvider?: WebSearchProvider
  webSearchApiKey?: string
  webSearchApiKeys?: WebSearchApiKeys
  webSearchProviderOrder?: WebSearchApiProvider[]
}

export interface Model {
  id: string
  object: string
  created: number
  owned_by: string
}

// Define base AI configuration without translations
const builtinProviderTemplates: AiConfig[] = [
  {
    key: 'chatgpt',
    title: 'ChatGPT',
    baseURL: 'https://api.openai.com/v1',
    icon: 'https://s2.loli.net/2025/06/25/cVMf586WTBYAju4.png',
    apiKeyUrl: 'https://platform.openai.com/api-keys'
  },
  {
    key: 'gemini',
    title: 'Gemini',
    baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai',
    icon: 'https://s2.loli.net/2025/06/25/JU2jVxLFsW4lB6S.png',
    apiKeyUrl: 'https://aistudio.google.com/app/apikey'
  },
  {
    key: 'ollama',
    title: 'Ollama',
    baseURL: 'http://localhost:11434/v1',
    icon: 'https://s2.loli.net/2025/06/25/legkEpHACDBQ5Xz.png',
  },
  {
    key: 'lmstudio',
    title: 'LM Studio',
    baseURL: 'http://localhost:1234/v1',
    icon: 'https://s2.loli.net/2025/06/25/IifFV4HTQ9dpGZE.png',
  },
]

const baseAiConfig = builtinProviderTemplates

export { baseAiConfig, builtinProviderTemplates }
