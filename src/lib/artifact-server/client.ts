// Fork（almanac ALMNC-121）：連到本機已在執行的 Artifact Server，讀「Artifact 審閱」清單、開審閱視窗。
// HTTP 請求、API 金鑰與審閱視窗都在 Tauri 端（src-tauri/src/artifact_server.rs）：避開 webview 的 CORS，
// 金鑰也不經過 webview——前端只拿得到「有沒有金鑰」。
// 清單的項目與數字全部來自 Artifact Server 的 /api/v1/insights，這裡只做合併與排序，不自己計算、不存副本。
// 錯誤只有固定的種類，不帶回應內容、不帶 API 金鑰。
import { z } from 'zod'

export const DEFAULT_ARTIFACT_SERVER_URL = 'http://127.0.0.1:8792'

export type ArtifactServerErrorKind =
  | 'unreachable'
  | 'timeout'
  | 'unauthorized'
  | 'forbidden'
  | 'notFound'
  | 'server'
  | 'invalidResponse'
  | 'invalidUrl'
  | 'invalidKey'
  | 'notConfigured'
  | 'storage'
  | 'window'

const ERROR_KINDS: readonly ArtifactServerErrorKind[] = [
  'unreachable', 'timeout', 'unauthorized', 'forbidden', 'notFound', 'server',
  'invalidResponse', 'invalidUrl', 'invalidKey', 'notConfigured', 'storage', 'window',
]

export class ArtifactServerError extends Error {
  readonly kind: ArtifactServerErrorKind
  readonly status: number | null

  constructor(kind: ArtifactServerErrorKind, status: number | null = null) {
    super(status === null ? `Artifact Server request failed: ${kind}` : `Artifact Server request failed: ${kind} (HTTP ${status})`)
    this.name = 'ArtifactServerError'
    this.kind = kind
    this.status = status
  }
}

/**
 * Tauri 指令失敗時回 `{ kind, status }`；其他形狀（例如這個平台沒有這個指令）一律當成連不上，
 * 不把原始錯誤內容帶出去。
 */
export function toArtifactServerError(error: unknown): ArtifactServerError {
  if (error instanceof ArtifactServerError) return error
  if (error && typeof error === 'object') {
    const { kind, status } = error as { kind?: unknown, status?: unknown }
    if (typeof kind === 'string' && (ERROR_KINDS as readonly string[]).includes(kind)) {
      return new ArtifactServerError(kind as ArtifactServerErrorKind, typeof status === 'number' ? status : null)
    }
  }
  return new ArtifactServerError('unreachable')
}

/** 使用者填的位址轉成標準形式；不是 http(s)、帶帳密、query 或 hash 的一律不收（Rust 端用同一套規則再檢查一次）。 */
export function normalizeArtifactServerUrl(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (url.username || url.password || url.search || url.hash) return null
  const path = url.pathname.replace(/\/+$/, '')
  return `${url.origin}${path}`
}

/** Artifact Server 只收 `Bearer [A-Za-z0-9._~-]+`。 */
export function isValidArtifactServerKey(key: string): boolean {
  return /^[A-Za-z0-9._~-]{1,512}$/.test(key)
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    const { invoke } = await import('@tauri-apps/api/core')
    return await invoke<T>(command, args)
  } catch (error) {
    throw toArtifactServerError(error)
  }
}

export interface ArtifactServerConfig {
  /** 空字串代表還沒設定。 */
  baseUrl: string
  hasKey: boolean
}

const configSchema = z.object({ baseUrl: z.string().nullable(), hasKey: z.boolean() })

function toConfig(body: unknown): ArtifactServerConfig {
  const parsed = configSchema.safeParse(body)
  if (!parsed.success) throw new ArtifactServerError('storage')
  return { baseUrl: parsed.data.baseUrl ?? '', hasKey: parsed.data.hasKey }
}

/** 讀目前的位址與「有沒有金鑰」。 */
export async function loadArtifactServerConfig(): Promise<ArtifactServerConfig> {
  return toConfig(await call('artifact_server_config'))
}

/** 存位址（必填）與金鑰（有填才換）。金鑰直接交給 Tauri 端存進安全儲存，回傳值不含金鑰。 */
export async function saveArtifactServerConfig(input: { baseUrl: string, apiKey?: string }): Promise<ArtifactServerConfig> {
  const baseUrl = normalizeArtifactServerUrl(input.baseUrl)
  if (baseUrl === null) throw new ArtifactServerError('invalidUrl')
  const apiKey = input.apiKey?.trim() ?? ''
  if (apiKey && !isValidArtifactServerKey(apiKey)) throw new ArtifactServerError('invalidKey')
  return toConfig(await call('artifact_server_save', { baseUrl, apiKey: apiKey || null }))
}

export async function deleteArtifactServerKey(): Promise<ArtifactServerConfig> {
  return toConfig(await call('artifact_server_delete_key'))
}

const insightsSchema = z.object({
  insights: z.object({
    since: z.string().nullable(),
    overview: z.object({
      recentArtifacts: z.array(z.object({
        artifactId: z.string(),
        projectId: z.string(),
        name: z.string(),
        latestVersionAt: z.string(),
        latestVersionNumber: z.number().int(),
      })),
    }),
    review: z.object({
      openThreads: z.number().int().nonnegative(),
      openThreadsByArtifact: z.array(z.object({
        artifactId: z.string(),
        projectId: z.string(),
        name: z.string(),
        openThreads: z.number().int().nonnegative(),
      })),
    }),
  }),
})

export interface ReviewQueueItem {
  artifactId: string
  projectId: string
  name: string
  /** 未解決的留言串數；0 代表只因為有新版本而列入。 */
  openThreads: number
  /** 只有在審閱視窗期間內有新版本時才有值。 */
  latestVersion: { number: number, at: string } | null
}

export interface ReviewQueue {
  items: ReviewQueueItem[]
  /** 整個 Artifact Server 的未解決留言串總數（清單只列前幾個 Artifact）。 */
  openThreads: number
}

/** 把 insights 回應整理成清單：有未解決留言串的在前（多的先），再來是最近有新版本的（新的先）。 */
export function reviewQueueFromInsights(body: unknown): ReviewQueue {
  const parsed = insightsSchema.safeParse(body)
  if (!parsed.success) throw new ArtifactServerError('invalidResponse')
  const { since, overview, review } = parsed.data.insights
  const items = new Map<string, ReviewQueueItem>()
  const key = (projectId: string, artifactId: string) => `${projectId}\u0000${artifactId}`
  for (const entry of review.openThreadsByArtifact) {
    if (entry.openThreads <= 0) continue
    items.set(key(entry.projectId, entry.artifactId), {
      artifactId: entry.artifactId, projectId: entry.projectId, name: entry.name, openThreads: entry.openThreads, latestVersion: null,
    })
  }
  const sinceMs = since === null ? null : Date.parse(since)
  for (const entry of overview.recentArtifacts) {
    if (sinceMs !== null && !(Date.parse(entry.latestVersionAt) >= sinceMs)) continue
    const latestVersion = { number: entry.latestVersionNumber, at: entry.latestVersionAt }
    const existing = items.get(key(entry.projectId, entry.artifactId))
    if (existing) existing.latestVersion = latestVersion
    else items.set(key(entry.projectId, entry.artifactId), {
      artifactId: entry.artifactId, projectId: entry.projectId, name: entry.name, openThreads: 0, latestVersion,
    })
  }
  const sorted = [...items.values()].sort((a, b) =>
    (b.openThreads - a.openThreads)
    || (Date.parse(b.latestVersion?.at ?? '') || 0) - (Date.parse(a.latestVersion?.at ?? '') || 0))
  return { items: sorted, openThreads: review.openThreads }
}

/** Tauri 端 GET /api/v1/insights?window=7d（所有專案的未解決留言串與最近版本），回應在這裡整理。 */
export async function fetchReviewQueue(): Promise<ReviewQueue> {
  return reviewQueueFromInsights(await call('artifact_server_insights'))
}

/** Tauri 端查該 Artifact 目前版本的 links.review，用獨立視窗頂層打開（不用 iframe）。 */
export async function openReviewWindow(item: Pick<ReviewQueueItem, 'artifactId' | 'projectId'>, title: string): Promise<void> {
  await call<void>('artifact_server_open_review', { projectId: item.projectId, artifactId: item.artifactId, title })
}
