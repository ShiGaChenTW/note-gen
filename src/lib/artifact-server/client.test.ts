// @vitest-environment jsdom
// Fork（almanac ALMNC-121）：Artifact Server 用戶端。HTTP 與金鑰在 Tauri 端，這裡用 mockIPC 模擬指令回傳。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  ArtifactServerError, deleteArtifactServerKey, fetchReviewQueue, loadArtifactServerConfig, normalizeArtifactServerUrl,
  openReviewWindow, reviewQueueFromInsights, saveArtifactServerConfig, toArtifactServerError,
} from './client'
import { installFakeTauri, insightsFixture, TEST_API_KEY, TEST_BASE_URL, uninstallFakeTauri, type FakeTauri } from './test-ipc'

let fake: FakeTauri

beforeEach(() => { fake = installFakeTauri({ baseUrl: TEST_BASE_URL, apiKey: TEST_API_KEY }) })
afterEach(() => uninstallFakeTauri())

async function failure(promise: Promise<unknown>): Promise<ArtifactServerError> {
  try {
    await promise
  } catch (error) {
    expect(error).toBeInstanceOf(ArtifactServerError)
    return error as ArtifactServerError
  }
  throw new Error('expected the request to fail')
}

describe('reviewQueueFromInsights', () => {
  it('清單的項目與數字和 insights 回應一致：未解決多的在前，再來是視窗內的新版本', () => {
    const queue = reviewQueueFromInsights(insightsFixture())

    expect(queue.openThreads).toBe(9)
    expect(queue.items).toEqual([
      { artifactId: 'art_spec', projectId: 'prj_a', name: '規格書.pdf', openThreads: 5, latestVersion: { number: 2, at: '2026-12-02T02:00:00.000Z' } },
      { artifactId: 'art_mock', projectId: 'prj_b', name: '原型.html', openThreads: 3, latestVersion: null },
      { artifactId: 'art_report', projectId: 'prj_a', name: '週報.html', openThreads: 0, latestVersion: { number: 4, at: '2026-12-03T06:00:00.000Z' } },
    ])
    // 20 天前的版本超出 insights 的 since，不列入
    expect(queue.items.some(item => item.artifactId === 'art_old')).toBe(false)
  })

  it('回應格式不符：invalidResponse', () => {
    expect(() => reviewQueueFromInsights({ hello: 'world' })).toThrowError(ArtifactServerError)
  })
})

describe('fetchReviewQueue', () => {
  it('呼叫 artifact_server_insights，不帶金鑰也不帶位址（都在 Tauri 端）', async () => {
    const queue = await fetchReviewQueue()
    expect(queue.items).toHaveLength(3)
    expect(fake.calls).toEqual([{ cmd: 'artifact_server_insights', args: {} }])
    expect(JSON.stringify(fake.calls)).not.toContain(TEST_API_KEY)
  })

  it('服務沒開：unreachable', async () => {
    fake.insights = { failure: { kind: 'unreachable', status: null } }
    expect((await failure(fetchReviewQueue())).kind).toBe('unreachable')
  })

  it('金鑰錯誤（401）：unauthorized，帶狀態碼', async () => {
    fake.insights = { failure: { kind: 'unauthorized', status: 401 } }
    const error = await failure(fetchReviewQueue())
    expect(error.kind).toBe('unauthorized')
    expect(error.status).toBe(401)
  })

  it('逾時、403、伺服器錯誤各自分類', async () => {
    for (const [kind, status] of [['timeout', null], ['forbidden', 403], ['server', 500]] as const) {
      fake.insights = { failure: { kind, status } }
      const error = await failure(fetchReviewQueue())
      expect([error.kind, error.status]).toEqual([kind, status])
    }
  })

  it('Tauri 端回傳看不懂的內容：invalidResponse', async () => {
    fake.insights = { hello: 'world' }
    expect((await failure(fetchReviewQueue())).kind).toBe('invalidResponse')
  })
})

describe('toArtifactServerError', () => {
  it('不認得的錯誤（例如這個平台沒有這個指令）當成連不上，不帶原始訊息', () => {
    const error = toArtifactServerError(new Error(`secret ${TEST_API_KEY}`))
    expect(error.kind).toBe('unreachable')
    expect(error.message).not.toContain(TEST_API_KEY)
    expect(toArtifactServerError({ kind: 'made-up' }).kind).toBe('unreachable')
    expect(toArtifactServerError({ kind: 'storage', status: null }).kind).toBe('storage')
  })
})

describe('設定', () => {
  it('讀回位址與「有沒有金鑰」，金鑰本身不回到前端', async () => {
    const config = await loadArtifactServerConfig()
    expect(config).toEqual({ baseUrl: TEST_BASE_URL, hasKey: true })
    expect(JSON.stringify(config)).not.toContain(TEST_API_KEY)
  })

  it('還沒設定時位址是空字串', async () => {
    fake.secure = { baseUrl: null, apiKey: null }
    expect(await loadArtifactServerConfig()).toEqual({ baseUrl: '', hasKey: false })
  })

  it('儲存時先在前端檢查格式，格式不對不呼叫 Tauri', async () => {
    expect((await failure(saveArtifactServerConfig({ baseUrl: 'ftp://127.0.0.1' }))).kind).toBe('invalidUrl')
    expect((await failure(saveArtifactServerConfig({ baseUrl: TEST_BASE_URL, apiKey: 'has space' }))).kind).toBe('invalidKey')
    expect(fake.calls).toEqual([])
  })

  it('儲存送標準化的位址；金鑰空白時送 null（不動舊金鑰）', async () => {
    await saveArtifactServerConfig({ baseUrl: 'http://127.0.0.1:9999/', apiKey: ' ' })
    expect(fake.calls.at(-1)).toEqual({ cmd: 'artifact_server_save', args: { baseUrl: 'http://127.0.0.1:9999', apiKey: null } })
    expect(fake.secure.apiKey).toBe(TEST_API_KEY)
  })

  it('移除金鑰', async () => {
    expect(await deleteArtifactServerKey()).toEqual({ baseUrl: TEST_BASE_URL, hasKey: false })
  })
})

describe('openReviewWindow', () => {
  it('把 project、artifact 與視窗標題交給 Tauri 端開獨立視窗', async () => {
    await openReviewWindow({ artifactId: 'art_spec', projectId: 'prj_a' }, '審閱：規格書.pdf')
    expect(fake.windows).toEqual([{ projectId: 'prj_a', artifactId: 'art_spec', title: '審閱：規格書.pdf' }])
  })

  it('視窗開不起來：window', async () => {
    fake.openFailure = { kind: 'window', status: null }
    expect((await failure(openReviewWindow({ artifactId: 'a', projectId: 'p' }, 't'))).kind).toBe('window')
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
