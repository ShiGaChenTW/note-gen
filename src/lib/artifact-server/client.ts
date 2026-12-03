// Fork（almanac ALMNC-121）：連到本機已在執行的 Artifact Server，讀「Artifact 審閱」清單與審閱頁網址。
// 只送 GET；清單的項目與數字全部來自 Artifact Server 的 /api/v1/insights，這裡只做合併與排序，不自己計算、不存副本。
// 錯誤訊息只有固定的種類，不帶回應內容、不帶 API 金鑰。
import { z } from 'zod'

export const DEFAULT_ARTIFACT_SERVER_URL = 'http://127.0.0.1:8792'
/** 「最近有新版本」看幾天；對應 insights 的 window 參數。 */
export const REVIEW_WINDOW = '7d'
export const DEFAULT_TIMEOUT_MS = 5_000

/** fetch 的最小形狀：App 裡用 @tauri-apps/plugin-http，測試用 Node 內建 fetch 打本機假伺服器。 */
export type FetchLike = (input: string, init: { method: 'GET', headers: Record<string, string>, signal: AbortSignal }) => Promise<Response>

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

export function artifactServerErrorKind(error: unknown): ArtifactServerErrorKind {
  return error instanceof ArtifactServerError ? error.kind : 'unreachable'
}

/** 使用者填的位址轉成標準形式；不是 http(s)、帶帳密、query 或 hash 的一律不收。 */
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

export interface ArtifactServerConnection {
  baseUrl: string
  apiKey: string
  fetch: FetchLike
  timeoutMs?: number
}

async function getJson(connection: ArtifactServerConnection, path: string): Promise<unknown> {
  const base = normalizeArtifactServerUrl(connection.baseUrl)
  if (base === null) throw new ArtifactServerError('invalidUrl')
  if (!isValidArtifactServerKey(connection.apiKey)) throw new ArtifactServerError('invalidKey')
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, connection.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  try {
    let response: Response
    try {
      response = await connection.fetch(`${base}${path}`, {
        method: 'GET',
        headers: { Accept: 'application/json', Authorization: `Bearer ${connection.apiKey}` },
        signal: controller.signal,
      })
    } catch {
      throw new ArtifactServerError(timedOut ? 'timeout' : 'unreachable')
    }
    if (response.status === 401) throw new ArtifactServerError('unauthorized', 401)
    if (response.status === 403) throw new ArtifactServerError('forbidden', 403)
    if (response.status === 404) throw new ArtifactServerError('notFound', 404)
    if (!response.ok) throw new ArtifactServerError('server', response.status)
    try {
      return await response.json()
    } catch {
      throw new ArtifactServerError(timedOut ? 'timeout' : 'invalidResponse')
    }
  } finally {
    clearTimeout(timer)
  }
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

/** GET /api/v1/insights?window=7d：所有專案的未解決留言串與最近版本。 */
export async function fetchReviewQueue(connection: ArtifactServerConnection): Promise<ReviewQueue> {
  const body = await getJson(connection, `/api/v1/insights?window=${REVIEW_WINDOW}`)
  return reviewQueueFromInsights(body)
}

const artifactDetailsSchema = z.object({
  current: z.object({ links: z.object({ review: z.string() }) }),
})

/**
 * GET /api/v1/artifacts/:id?projectId=…：目前版本的審閱頁網址（links.review）。
 * 只收跟設定位址同一個 origin 的網址，避免被回應導去別的地方。
 */
export async function fetchReviewUrl(connection: ArtifactServerConnection, item: Pick<ReviewQueueItem, 'artifactId' | 'projectId'>): Promise<string> {
  const query = new URLSearchParams({ projectId: item.projectId }).toString()
  const body = await getJson(connection, `/api/v1/artifacts/${encodeURIComponent(item.artifactId)}?${query}`)
  const parsed = artifactDetailsSchema.safeParse(body)
  if (!parsed.success) throw new ArtifactServerError('invalidResponse')
  let review: URL
  try {
    review = new URL(parsed.data.current.links.review)
  } catch {
    throw new ArtifactServerError('invalidResponse')
  }
  const base = new URL(normalizeArtifactServerUrl(connection.baseUrl)!)
  if (review.origin !== base.origin || !review.pathname.startsWith('/review')) throw new ArtifactServerError('invalidResponse')
  return review.toString()
}
