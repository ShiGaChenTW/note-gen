// Fork（almanac ALMNC-121）：Artifact Server 用戶端，對真的本機 HTTP 假伺服器發請求（不 mock 模組）。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  ArtifactServerError, fetchReviewQueue, fetchReviewUrl, normalizeArtifactServerUrl, type FetchLike,
} from './client'
import { closedPortUrl, json, startFakeArtifactServer, TEST_API_KEY, type FakeArtifactServer } from './test-server'

const nodeFetch: FetchLike = (input, init) => fetch(input, init)

let server: FakeArtifactServer

beforeEach(async () => { server = await startFakeArtifactServer() })
afterEach(async () => { await server.close() })

function connection(overrides: Partial<Parameters<typeof fetchReviewQueue>[0]> = {}) {
  return { baseUrl: server.baseUrl, apiKey: TEST_API_KEY, fetch: nodeFetch, ...overrides }
}

async function failure(promise: Promise<unknown>): Promise<ArtifactServerError> {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(ArtifactServerError)
    return error as ArtifactServerError
  }
  throw new Error('expected the request to fail')
}

describe('fetchReviewQueue', () => {
  it('清單的項目與數字和 insights 回應一致：未解決多的在前，再來是視窗內的新版本', async () => {
    const queue = await fetchReviewQueue(connection())

    expect(queue.openThreads).toBe(9)
    expect(queue.items).toEqual([
      { artifactId: 'art_spec', projectId: 'prj_a', name: '規格書.pdf', openThreads: 5, latestVersion: { number: 2, at: '2026-12-02T02:00:00.000Z' } },
      { artifactId: 'art_mock', projectId: 'prj_b', name: '原型.html', openThreads: 3, latestVersion: null },
      { artifactId: 'art_report', projectId: 'prj_a', name: '週報.html', openThreads: 0, latestVersion: { number: 4, at: '2026-12-03T06:00:00.000Z' } },
    ])
    // 20 天前的版本超出 insights 的 since，不列入
    expect(queue.items.some(item => item.artifactId === 'art_old')).toBe(false)
  })

  it('只送 GET /api/v1/insights?window=7d，帶 Bearer 金鑰', async () => {
    await fetchReviewQueue(connection({ baseUrl: `${server.baseUrl}/` }))
    expect(server.requests).toEqual([{ method: 'GET', url: '/api/v1/insights?window=7d', authorization: `Bearer ${TEST_API_KEY}` }])
  })

  it('服務沒開：unreachable', async () => {
    const error = await failure(fetchReviewQueue(connection({ baseUrl: await closedPortUrl() })))
    expect(error.kind).toBe('unreachable')
  })

  it('金鑰錯誤（401）：unauthorized', async () => {
    const error = await failure(fetchReviewQueue(connection({ apiKey: 'wrong-key' })))
    expect(error.kind).toBe('unauthorized')
    expect(error.status).toBe(401)
  })

  it('沒有讀取權限（403）：forbidden', async () => {
    server.setHandler((_request, response) => json(response, 403, { error: { code: 'FORBIDDEN' } }))
    expect((await failure(fetchReviewQueue(connection()))).kind).toBe('forbidden')
  })

  it('逾時：伺服器一直不回應時在 timeoutMs 後放棄', async () => {
    server.setHandler(() => { /* 不回應 */ })
    const started = Date.now()
    const error = await failure(fetchReviewQueue(connection({ timeoutMs: 150 })))
    expect(error.kind).toBe('timeout')
    expect(Date.now() - started).toBeLessThan(2_000)
  })

  it('回應格式不符：invalidResponse', async () => {
    server.setHandler((_request, response) => json(response, 200, { hello: 'world' }))
    expect((await failure(fetchReviewQueue(connection()))).kind).toBe('invalidResponse')
  })

  it('伺服器錯誤的訊息不帶回應內容、也不帶金鑰', async () => {
    server.setHandler((request, response) => json(response, 500, { echoed: request.headers.authorization }))
    const error = await failure(fetchReviewQueue(connection()))
    expect(error.kind).toBe('server')
    expect(error.status).toBe(500)
    expect(error.message).not.toContain(TEST_API_KEY)
    expect(String(error.stack)).not.toContain(TEST_API_KEY)
  })

  it('位址或金鑰格式不對時不發請求', async () => {
    expect((await failure(fetchReviewQueue(connection({ baseUrl: 'ftp://127.0.0.1' })))).kind).toBe('invalidUrl')
    expect((await failure(fetchReviewQueue(connection({ apiKey: 'has space' })))).kind).toBe('invalidKey')
    expect(server.requests).toEqual([])
  })
})

describe('fetchReviewUrl', () => {
  it('回傳 artifact 詳細資料裡的 current.links.review', async () => {
    const url = await fetchReviewUrl(connection(), { artifactId: 'art_spec', projectId: 'prj_a' })
    expect(url).toBe(`${server.baseUrl}/review?artifact=art_spec&project=prj_a&version=ver_art_spec&view=focus`)
    expect(server.requests.at(-1)).toMatchObject({ method: 'GET', url: '/api/v1/artifacts/art_spec?projectId=prj_a' })
  })

  it('不開跟設定位址不同 origin 的網址', async () => {
    server.setHandler((_request, response) => json(response, 200, { current: { links: { review: 'https://evil.example/review?x=1' } } }))
    expect((await failure(fetchReviewUrl(connection(), { artifactId: 'a', projectId: 'p' }))).kind).toBe('invalidResponse')
  })
})

describe('normalizeArtifactServerUrl', () => {
  it('去掉結尾斜線；不收非 http(s)、帶帳密、query 或 hash 的位址', () => {
    expect(normalizeArtifactServerUrl(' http://127.0.0.1:8792/ ')).toBe('http://127.0.0.1:8792')
    expect(normalizeArtifactServerUrl('https://as.example/base/')).toBe('https://as.example/base')
    expect(normalizeArtifactServerUrl('file:///etc/passwd')).toBeNull()
    expect(normalizeArtifactServerUrl('http://user:pass@127.0.0.1:8792')).toBeNull()
    expect(normalizeArtifactServerUrl('http://127.0.0.1:8792/?token=x')).toBeNull()
    expect(normalizeArtifactServerUrl('')).toBeNull()
  })
})
