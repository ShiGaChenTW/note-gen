// Fork（almanac ALMNC-121）：Artifact Server 連線設定與「Artifact 審閱」清單的狀態。
// 清單只存在記憶體（每次打開總覽重新向 Artifact Server 要），不寫進 store.json。
// 位址與金鑰都由 Tauri 端保管；這裡只記位址與「有沒有金鑰」。
// 任何失敗都只變成 error 狀態，不丟出去，免得影響總覽其他區塊。
import { create } from 'zustand'
import {
  deleteArtifactServerKey, fetchReviewQueue, loadArtifactServerConfig, openReviewWindow, saveArtifactServerConfig,
  toArtifactServerError, type ArtifactServerErrorKind, type ReviewQueueItem,
} from '@/lib/artifact-server/client'

/** storage：讀不到安全儲存；window：審閱視窗開不起來。 */
export type ArtifactServerIssue = ArtifactServerErrorKind

export interface ReviewQueueState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  items: ReviewQueueItem[]
  openThreads: number
  error: { kind: ArtifactServerIssue, status: number | null } | null
}

interface ArtifactServerState {
  loaded: boolean
  baseUrl: string
  hasKey: boolean
  /** 讀不到設定或安全儲存時的原因；設定頁顯示。 */
  configError: ArtifactServerIssue | null
  queue: ReviewQueueState
  /** 正在開審閱頁的 Artifact（`projectId/artifactId`）。 */
  opening: string | null
  openError: { key: string, kind: ArtifactServerIssue } | null
  init: () => Promise<void>
  save: (input: { baseUrl: string, apiKey?: string }) => Promise<void>
  removeKey: () => Promise<void>
  refresh: () => Promise<void>
  openReview: (item: ReviewQueueItem, title: string) => Promise<void>
}

const EMPTY_QUEUE: ReviewQueueState = { status: 'idle', items: [], openThreads: 0, error: null }

export function isArtifactServerConfigured(state: Pick<ArtifactServerState, 'baseUrl' | 'hasKey'>): boolean {
  return Boolean(state.baseUrl) && state.hasKey
}

/** 錯誤種類對應到 artifactServer.errors.<kind>；沒有專屬文案的歸到最接近的一類。 */
export function issueMessageKey(kind: ArtifactServerIssue): string {
  if (kind === 'invalidKey' || kind === 'notConfigured') return 'unauthorized'
  if (kind === 'invalidUrl' || kind === 'notFound') return 'invalidResponse'
  return kind
}

export function reviewItemKey(item: Pick<ReviewQueueItem, 'projectId' | 'artifactId'>): string {
  return `${item.projectId}/${item.artifactId}`
}

function issueOf(error: unknown): { kind: ArtifactServerIssue, status: number | null } {
  const failure = toArtifactServerError(error)
  return { kind: failure.kind, status: failure.status }
}

let loading: Promise<void> | null = null
let refreshSeq = 0

const useArtifactServerStore = create<ArtifactServerState>((set, get) => ({
  loaded: false,
  baseUrl: '',
  hasKey: false,
  configError: null,
  queue: EMPTY_QUEUE,
  opening: null,
  openError: null,

  init: async () => {
    if (get().loaded) return
    loading ??= (async () => {
      try {
        const { baseUrl, hasKey } = await loadArtifactServerConfig()
        set({ loaded: true, baseUrl, hasKey, configError: null })
      } catch {
        // 只記種類；錯誤內容可能帶系統訊息，不印出來
        set({ loaded: true, configError: 'storage' })
      } finally {
        loading = null
      }
    })()
    await loading
  },

  save: async (input) => {
    const { baseUrl, hasKey } = await saveArtifactServerConfig(input)
    set({ baseUrl, hasKey, configError: null, queue: EMPTY_QUEUE })
  },

  removeKey: async () => {
    const { baseUrl, hasKey } = await deleteArtifactServerKey()
    set({ baseUrl, hasKey, queue: EMPTY_QUEUE })
  },

  refresh: async () => {
    if (!isArtifactServerConfigured(get())) {
      set({ queue: EMPTY_QUEUE })
      return
    }
    const seq = ++refreshSeq
    set(state => ({ queue: { ...state.queue, status: 'loading', error: null } }))
    try {
      const result = await fetchReviewQueue()
      if (seq !== refreshSeq) return
      set({ queue: { status: 'ready', items: result.items, openThreads: result.openThreads, error: null } })
    } catch (error) {
      if (seq !== refreshSeq) return
      set(state => ({ queue: { ...state.queue, status: 'error', error: issueOf(error) } }))
    }
  },

  openReview: async (item, title) => {
    const key = reviewItemKey(item)
    if (get().opening) return
    set({ opening: key, openError: null })
    try {
      await openReviewWindow(item, title)
      set({ opening: null })
    } catch (error) {
      set({ opening: null, openError: { key, kind: issueOf(error).kind } })
    }
  },
}))

export default useArtifactServerStore
