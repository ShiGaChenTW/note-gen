// Fork（almanac ALMNC-121）：Artifact Server 設定與審閱清單狀態。
// I/O 換成記憶體裡的設定與鑰匙圈（configureArtifactServerPorts），HTTP 打真的本機假伺服器。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { configureArtifactServerPorts, ARTIFACT_SERVER_SETTINGS_KEY, type ArtifactServerPorts } from '@/lib/artifact-server/settings'
import type { FetchLike } from '@/lib/artifact-server/client'
import { closedPortUrl, startFakeArtifactServer, TEST_API_KEY, type FakeArtifactServer } from '@/lib/artifact-server/test-server'
import { filterSyncData } from '@/config/sync-exclusions'
import useArtifactServerStore from './artifact-server'

const INITIAL = useArtifactServerStore.getState()

interface Memory {
  settingsFile: Record<string, unknown>
  keychain: Map<string, string>
  windows: { label: string, url: string, title: string }[]
}

function memoryPorts(memory: Memory, overrides: Partial<ArtifactServerPorts> = {}): Partial<ArtifactServerPorts> {
  return {
    readSettings: async () => memory.settingsFile[ARTIFACT_SERVER_SETTINGS_KEY],
    writeSettings: async (value) => { memory.settingsFile[ARTIFACT_SERVER_SETTINGS_KEY] = structuredClone(value) },
    readSecret: async () => memory.keychain.get('artifact-server.api-key') ?? null,
    writeSecret: async (value) => { memory.keychain.set('artifact-server.api-key', value) },
    deleteSecret: async () => { memory.keychain.delete('artifact-server.api-key') },
    fetch: async () => ((input, init) => fetch(input, init)) as FetchLike,
    openWindow: async (options) => { memory.windows.push(options) },
    ...overrides,
  }
}

let server: FakeArtifactServer
let memory: Memory
const logged: unknown[][] = []

beforeEach(async () => {
  server = await startFakeArtifactServer()
  memory = { settingsFile: {}, keychain: new Map(), windows: [] }
  configureArtifactServerPorts(memoryPorts(memory))
  useArtifactServerStore.setState(INITIAL, true)
  logged.length = 0
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => { logged.push(args) })
  }
})

afterEach(async () => {
  vi.restoreAllMocks()
  configureArtifactServerPorts(null)
  await server.close()
})

const store = () => useArtifactServerStore.getState()

async function configure(baseUrl = server.baseUrl, apiKey = TEST_API_KEY) {
  await store().init()
  await store().save({ baseUrl, apiKey })
}

describe('Artifact Server 設定', () => {
  it('API 金鑰只進鑰匙圈：設定檔裡只有位址，設定同步也帶不走位址', async () => {
    await configure()

    expect(memory.keychain.get('artifact-server.api-key')).toBe(TEST_API_KEY)
    expect(memory.settingsFile).toEqual({ [ARTIFACT_SERVER_SETTINGS_KEY]: { baseUrl: server.baseUrl } })
    expect(JSON.stringify(memory.settingsFile)).not.toContain(TEST_API_KEY)
    expect(JSON.stringify(store())).not.toContain(TEST_API_KEY)
    expect(filterSyncData({ ...memory.settingsFile, theme: 'dark' })).toEqual({ theme: 'dark' })
  })

  it('重新打開時從設定檔與鑰匙圈讀回；只改位址時不動金鑰', async () => {
    await configure()
    useArtifactServerStore.setState(INITIAL, true)
    await store().init()
    expect(store()).toMatchObject({ loaded: true, baseUrl: server.baseUrl, hasKey: true })

    await store().save({ baseUrl: 'http://127.0.0.1:9999/', apiKey: '' })
    expect(memory.keychain.get('artifact-server.api-key')).toBe(TEST_API_KEY)
    expect(store().baseUrl).toBe('http://127.0.0.1:9999')
  })

  it('鑰匙圈讀不到時標成 storage，不丟出錯誤', async () => {
    memory.settingsFile[ARTIFACT_SERVER_SETTINGS_KEY] = { baseUrl: server.baseUrl }
    configureArtifactServerPorts(memoryPorts(memory, { readSecret: async () => { throw new Error(`keychain denied ${TEST_API_KEY}`) } }))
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
    await configure(await closedPortUrl())
    await store().refresh()
    expect(store().queue).toMatchObject({ status: 'error', error: { kind: 'unreachable' } })
  })

  it('金鑰錯誤：error unauthorized（401）', async () => {
    await configure(server.baseUrl, 'revoked-key')
    await store().refresh()
    expect(store().queue).toMatchObject({ status: 'error', error: { kind: 'unauthorized', status: 401 } })
  })

  it('逾時：伺服器不回應時，5 秒後變成 error timeout', async () => {
    server.setHandler(() => { /* 不回應 */ })
    await configure()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const pending = store().refresh()
      await vi.advanceTimersByTimeAsync(5_100)
      await pending
    } finally {
      vi.useRealTimers()
    }
    expect(store().queue).toMatchObject({ status: 'error', error: { kind: 'timeout' } })
  })

  it('成功或失敗都不會把金鑰印進 log', async () => {
    await configure()
    await store().refresh()
    server.setHandler((request, response) => {
      response.writeHead(500, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ echoed: request.headers.authorization }))
    })
    await store().refresh()
    await store().openReview(store().queue.items[0], 'Review')
    configureArtifactServerPorts(memoryPorts(memory, { readSecret: async () => { throw new Error(`denied ${TEST_API_KEY}`) } }))
    await store().refresh()

    expect(JSON.stringify(logged)).not.toContain(TEST_API_KEY)
    expect(JSON.stringify(store())).not.toContain(TEST_API_KEY)
  })

  it('點項目：向 API 要 links.review，用每個 Artifact 一個的獨立視窗開', async () => {
    await configure()
    await store().refresh()
    await store().openReview(store().queue.items[0], '審閱：規格書.pdf')

    expect(memory.windows).toEqual([{
      label: 'artifact-review-prj_a-art_spec',
      url: `${server.baseUrl}/review?artifact=art_spec&project=prj_a&version=ver_art_spec&view=focus`,
      title: '審閱：規格書.pdf',
    }])
    expect(server.requests.every(request => request.method === 'GET')).toBe(true)
    expect(store().opening).toBeNull()
  })

  it('沒設定時不讀鑰匙圈、不發請求', async () => {
    const readSecret = vi.fn(async () => null)
    configureArtifactServerPorts(memoryPorts(memory, { readSecret }))
    await store().init()
    expect(readSecret).not.toHaveBeenCalled()
    await store().refresh()
    expect(store().queue.status).toBe('idle')
    expect(server.requests).toEqual([])
  })
})
