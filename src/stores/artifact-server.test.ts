// @vitest-environment jsdom
// Fork（almanac ALMNC-121）：Artifact Server 設定與審閱清單狀態。Tauri 指令用 mockIPC 模擬（test-ipc.ts）。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  insightsFixture, installFakeTauri, TEST_API_KEY, TEST_BASE_URL, uninstallFakeTauri, type FakeTauri,
} from '@/lib/artifact-server/test-ipc'
import useArtifactServerStore from './artifact-server'

const INITIAL = useArtifactServerStore.getState()

let fake: FakeTauri
const logged: unknown[][] = []

beforeEach(() => {
  fake = installFakeTauri()
  useArtifactServerStore.setState(INITIAL, true)
  logged.length = 0
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => { logged.push(args) })
  }
})

afterEach(() => {
  vi.restoreAllMocks()
  uninstallFakeTauri()
})

const store = () => useArtifactServerStore.getState()

async function configure(baseUrl = TEST_BASE_URL, apiKey = TEST_API_KEY) {
  await store().init()
  await store().save({ baseUrl, apiKey })
}

describe('Artifact Server 設定', () => {
  it('API 金鑰交給 Tauri 端，store 裡只有位址與「有金鑰」', async () => {
    await configure()

    expect(fake.secure).toEqual({ baseUrl: TEST_BASE_URL, apiKey: TEST_API_KEY })
    expect(store()).toMatchObject({ baseUrl: TEST_BASE_URL, hasKey: true })
    expect(JSON.stringify(store())).not.toContain(TEST_API_KEY)
  })

  it('重新打開時從 Tauri 端讀回；只改位址時不動金鑰', async () => {
    await configure()
    useArtifactServerStore.setState(INITIAL, true)
    await store().init()
    expect(store()).toMatchObject({ loaded: true, baseUrl: TEST_BASE_URL, hasKey: true })

    await store().save({ baseUrl: 'http://127.0.0.1:9999/', apiKey: '' })
    expect(fake.secure.apiKey).toBe(TEST_API_KEY)
    expect(store().baseUrl).toBe('http://127.0.0.1:9999')
  })

  it('移除金鑰後變成未設定，清單清空', async () => {
    await configure()
    await store().refresh()
    await store().removeKey()
    expect(store()).toMatchObject({ hasKey: false, queue: { status: 'idle', items: [] } })
  })

  it('安全儲存讀不到時標成 storage，不丟出錯誤', async () => {
    fake.configFailure = { kind: 'storage', status: null }
    await store().init()
    expect(store()).toMatchObject({ loaded: true, configError: 'storage', hasKey: false })
  })
})

describe('Artifact 審閱清單', () => {
  it('正常：清單和 API 回應一致', async () => {
    await configure()
    await store().refresh()
    const { queue } = store()
    expect(queue.status).toBe('ready')
    expect(queue.openThreads).toBe(9)
    expect(queue.items.map(item => [item.name, item.openThreads, item.latestVersion?.number ?? null])).toEqual([
      ['規格書.pdf', 5, 2],
      ['原型.html', 3, null],
      ['週報.html', 0, 4],
    ])
  })

  it('服務沒開：error unreachable', async () => {
    await configure()
    fake.insights = { failure: { kind: 'unreachable', status: null } }
    await store().refresh()
    expect(store().queue).toMatchObject({ status: 'error', error: { kind: 'unreachable' } })
  })

  it('金鑰錯誤：error unauthorized（401）', async () => {
    await configure()
    fake.insights = { failure: { kind: 'unauthorized', status: 401 } }
    await store().refresh()
    expect(store().queue).toMatchObject({ status: 'error', error: { kind: 'unauthorized', status: 401 } })
  })

  it('逾時：error timeout', async () => {
    await configure()
    fake.insights = { failure: { kind: 'timeout', status: null } }
    await store().refresh()
    expect(store().queue).toMatchObject({ status: 'error', error: { kind: 'timeout' } })
  })

  it('失敗後再重新整理成功，回到正常清單', async () => {
    await configure()
    fake.insights = { failure: { kind: 'unreachable', status: null } }
    await store().refresh()
    fake.insights = insightsFixture()
    await store().refresh()
    expect(store().queue).toMatchObject({ status: 'ready', error: null })
    expect(store().queue.items).toHaveLength(3)
  })

  it('成功或失敗都不會把金鑰印進 log', async () => {
    await configure()
    await store().refresh()
    fake.insights = { failure: { kind: 'server', status: 500 } }
    await store().refresh()
    await store().openReview(store().queue.items[0], 'Review')

    expect(JSON.stringify(logged)).not.toContain(TEST_API_KEY)
    expect(JSON.stringify(store())).not.toContain(TEST_API_KEY)
  })

  it('點項目：交給 Tauri 端用獨立視窗開該 Artifact 的審閱頁', async () => {
    await configure()
    await store().refresh()
    await store().openReview(store().queue.items[0], '審閱：規格書.pdf')

    expect(fake.windows).toEqual([{ projectId: 'prj_a', artifactId: 'art_spec', title: '審閱：規格書.pdf' }])
    expect(store().opening).toBeNull()
    expect(store().openError).toBeNull()
  })

  it('審閱視窗開不起來：只標在那一列', async () => {
    await configure()
    await store().refresh()
    fake.openFailure = { kind: 'window', status: null }
    await store().openReview(store().queue.items[1], 'x')
    expect(store().openError).toEqual({ key: 'prj_b/art_mock', kind: 'window' })
    expect(store().queue.status).toBe('ready')
  })

  it('沒設定時不發請求', async () => {
    await store().init()
    await store().refresh()
    expect(store().queue.status).toBe('idle')
    expect(fake.calls.map(call => call.cmd)).toEqual(['artifact_server_config'])
  })
})
