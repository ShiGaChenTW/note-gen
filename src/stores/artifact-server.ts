// Fork（almanac ALMNC-121）：Artifact Server 連線設定與「Artifact 審閱」清單的狀態。
// 清單只存在記憶體（每次打開總覽重新向 Artifact Server 要），不寫進 store.json。
// 任何失敗都只變成 error 狀態，不丟出去，免得影響總覽其他區塊。
import { create } from 'zustand'
import {
  ArtifactServerError, artifactServerErrorKind, fetchReviewQueue, fetchReviewUrl,
  type ArtifactServerErrorKind, type ReviewQueueItem,
} from '@/lib/artifact-server/client'
import { artifactServerPorts, loadArtifactServerConfig, saveArtifactServerConfig } from '@/lib/artifact-server/settings'
import { reviewWindowLabel } from '@/lib/artifact-server/review-window'

/** storage：讀不到安全儲存；window：審閱視窗開不起來。 */
export type ArtifactServerIssue = ArtifactServerErrorKind | 'storage' | 'window'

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
  if (kind === 'invalidKey') return 'unauthorized'
  if (kind === 'invalidUrl' || kind === 'notFound') return 'invalidResponse'
  return kind
}

export function reviewItemKey(item: Pick<ReviewQueueItem, 'projectId' | 'artifactId'>): string {
  return `${item.projectId}/${item.artifactId}`
}

function issueOf(error: unknown): { kind: ArtifactServerIssue, status: number | null } {
  if (error instanceof ArtifactServerError) return { kind: error.kind, status: error.status }
  return { kind: 'storage', status: null }
}

let loading: Promise<void> | null = null
let refreshSeq = 0

/** 讀出金鑰；讀不到（安全儲存拒絕）時丟 storage 類錯誤。 */
async function connection() {
  const ports = artifactServerPorts()
  const apiKey = await ports.readSecret()
  if (!apiKey) throw new ArtifactServerError('unauthorized')
  return { ports, apiKey }
}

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
        const { settings, hasKey } = await loadArtifactServerConfig()
        set({ loaded: true, baseUrl: settings.baseUrl, hasKey, configError: null })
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
    const settings = await saveArtifactServerConfig(input)
    const hasKey = input.apiKey?.trim() ? true : get().hasKey
    set({ baseUrl: settings.baseUrl, hasKey, configError: null, queue: EMPTY_QUEUE })
  },

  removeKey: async () => {
    await artifactServerPorts().deleteSecret()
    set({ hasKey: false, queue: EMPTY_QUEUE })
  },

  refresh: async () => {
    const { baseUrl } = get()
    if (!isArtifactServerConfigured(get())) {
      set({ queue: EMPTY_QUEUE })
      return
    }
    const seq = ++refreshSeq
    set(state => ({ queue: { ...state.queue, status: 'loading', error: null } }))
    try {
      const { ports, apiKey } = await connection()
      const result = await fetchReviewQueue({ baseUrl, apiKey, fetch: await ports.fetch() })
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
      const { ports, apiKey } = await connection()
      const url = await fetchReviewUrl({ baseUrl: get().baseUrl, apiKey, fetch: await ports.fetch() }, item)
      try {
        await ports.openWindow({ label: reviewWindowLabel(item.projectId, item.artifactId), url, title })
      } catch {
        set({ opening: null, openError: { key, kind: 'window' } })
        return
      }
      set({ opening: null })
    } catch (error) {
      const kind: ArtifactServerIssue = error instanceof ArtifactServerError ? artifactServerErrorKind(error) : 'storage'
      set({ opening: null, openError: { key, kind } })
    }
  },
}))

export default useArtifactServerStore
