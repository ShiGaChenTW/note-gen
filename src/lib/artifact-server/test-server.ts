// Fork（almanac ALMNC-121）：測試用的本機假 Artifact Server。真的開一個 HTTP 埠回固定 JSON，記下收到的請求；
// 只給 *.test.ts(x) 用，不進 App。
import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { FetchLike } from './client'

export interface RecordedRequest {
  method: string
  url: string
  authorization: string | undefined
}

export type FakeHandler = (request: IncomingMessage, response: ServerResponse) => void

export interface FakeArtifactServer {
  baseUrl: string
  requests: RecordedRequest[]
  setHandler: (handler: FakeHandler) => void
  close: () => Promise<void>
}

export const TEST_API_KEY = 'as_test.key-0123456789_abcdefghijklmnop'

export function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify(body))
}

export function insightsFixture(baseNow = Date.parse('2026-12-03T08:00:00.000Z')) {
  const hoursAgo = (hours: number) => new Date(baseNow - hours * 3_600_000).toISOString()
  return {
    insights: {
      generatedAt: hoursAgo(0),
      projectId: null,
      since: hoursAgo(24 * 7),
      window: '7d',
      overview: {
        artifactCount: 5,
        recentArtifacts: [
          { artifactId: 'art_report', projectId: 'prj_a', name: '週報.html', latestVersionAt: hoursAgo(2), latestVersionNumber: 4 },
          { artifactId: 'art_spec', projectId: 'prj_a', name: '規格書.pdf', latestVersionAt: hoursAgo(30), latestVersionNumber: 2 },
          { artifactId: 'art_old', projectId: 'prj_b', name: '舊簡報.html', latestVersionAt: hoursAgo(24 * 20), latestVersionNumber: 7 },
        ],
      },
      review: {
        openThreads: 9,
        openThreadsByArtifact: [
          { artifactId: 'art_spec', projectId: 'prj_a', name: '規格書.pdf', openThreads: 5 },
          { artifactId: 'art_mock', projectId: 'prj_b', name: '原型.html', openThreads: 3 },
        ],
      },
    },
  }
}

/** 標準回應：insights 與 artifact 詳細資料；Authorization 不是 TEST_API_KEY 就回 401。 */
export const defaultHandler = (baseUrl: () => string): FakeHandler => (request, response) => {
  if (request.headers.authorization !== `Bearer ${TEST_API_KEY}`) {
    json(response, 401, { error: { code: 'AUTHENTICATION_REQUIRED', message: 'Authentication is required.' } })
    return
  }
  const url = new URL(request.url ?? '/', 'http://localhost')
  if (request.method === 'GET' && url.pathname === '/api/v1/insights') {
    json(response, 200, insightsFixture())
    return
  }
  const match = /^\/api\/v1\/artifacts\/([^/]+)$/.exec(url.pathname)
  if (request.method === 'GET' && match) {
    const artifactId = decodeURIComponent(match[1])
    const projectId = url.searchParams.get('projectId') ?? ''
    const review = `${baseUrl()}/review?artifact=${artifactId}&project=${projectId}&version=ver_${artifactId}&view=focus`
    json(response, 200, { artifact: { id: artifactId, projectId }, current: { links: { review, version: 'http://x.content.localhost/' } } })
    return
  }
  json(response, 404, { error: { code: 'NOT_FOUND' } })
}

export async function startFakeArtifactServer(): Promise<FakeArtifactServer> {
  const requests: RecordedRequest[] = []
  let baseUrl = ''
  let handler: FakeHandler = defaultHandler(() => baseUrl)
  const server: Server = createServer((request, response) => {
    requests.push({ method: request.method ?? '', url: request.url ?? '', authorization: request.headers.authorization })
    handler(request, response)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return {
    baseUrl,
    requests,
    setHandler: (next) => { handler = next },
    close: () => new Promise<void>((resolve) => {
      server.closeAllConnections()
      server.close(() => resolve())
    }),
  }
}

/** 開一個埠再關掉，拿到一定沒人在聽的位址（模擬服務沒開）。 */
export async function closedPortUrl(): Promise<string> {
  const server = createServer()
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as AddressInfo).port
  await new Promise<void>(resolve => server.close(() => resolve()))
  return `http://127.0.0.1:${port}`
}

/**
 * 用 node:http 實作的 fetch。jsdom 環境的全域 fetch 會套瀏覽器的 CORS 規則（App 裡的 plugin-http 不會），
 * UI 測試改用這個直接打假伺服器；回傳物件只實作用戶端用到的 status、ok、json()。
 */
export const nodeHttpFetch: FetchLike = (input, init) => new Promise((resolve, reject) => {
  const url = new URL(input)
  const request = httpRequest(url, { method: init.method, headers: init.headers }, (response) => {
    const chunks: Buffer[] = []
    response.on('data', (chunk: Buffer) => chunks.push(chunk))
    response.on('error', reject)
    response.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      const status = response.statusCode ?? 0
      resolve({ status, ok: status >= 200 && status < 300, json: async () => JSON.parse(text) } as unknown as Response)
    })
  })
  request.on('error', reject)
  init.signal.addEventListener('abort', () => request.destroy(new Error('aborted')))
  request.end()
})
