// Fork（almanac ALMNC-121）：測試用的假 Tauri 端（mockIPC）。模擬 src-tauri/src/artifact_server.rs 的五個指令：
// 安全儲存放在記憶體、insights 回固定資料或指定的錯誤、開視窗只記下參數。只給 *.test.ts(x) 用，不進 App。
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks'

export const TEST_API_KEY = 'as_test.key-0123456789_abcdefghijklmnop'
export const TEST_BASE_URL = 'http://127.0.0.1:8792'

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

export interface Failure { kind: string, status: number | null }

export interface FakeTauri {
  /** Tauri 端安全儲存（不是 store.json）。 */
  secure: { baseUrl: string | null, apiKey: string | null }
  calls: { cmd: string, args: Record<string, unknown> }[]
  windows: { projectId: string, artifactId: string, title: string }[]
  /** 下一次 insights 回什麼；Failure 代表指令失敗。 */
  insights: unknown | { failure: Failure }
  openFailure: Failure | null
  configFailure: Failure | null
}

export function installFakeTauri(initial: Partial<FakeTauri['secure']> = {}): FakeTauri {
  const fake: FakeTauri = {
    secure: { baseUrl: initial.baseUrl ?? null, apiKey: initial.apiKey ?? null },
    calls: [],
    windows: [],
    insights: insightsFixture(),
    openFailure: null,
    configFailure: null,
  }
  const config = () => ({ baseUrl: fake.secure.baseUrl, hasKey: Boolean(fake.secure.baseUrl && fake.secure.apiKey) })
  const connected = () => {
    if (!fake.secure.baseUrl) throw { kind: 'notConfigured', status: null }
    if (!fake.secure.apiKey) throw { kind: 'invalidKey', status: null }
  }
  mockIPC((cmd, payload) => {
    const args = (payload ?? {}) as Record<string, unknown>
    fake.calls.push({ cmd, args })
    switch (cmd) {
      case 'artifact_server_config':
        if (fake.configFailure) throw fake.configFailure
        return config()
      case 'artifact_server_save':
        fake.secure.baseUrl = String(args.baseUrl)
        if (typeof args.apiKey === 'string' && args.apiKey) fake.secure.apiKey = args.apiKey
        return config()
      case 'artifact_server_delete_key':
        fake.secure.apiKey = null
        return config()
      case 'artifact_server_insights': {
        connected()
        const next = fake.insights as { failure?: Failure }
        if (next && typeof next === 'object' && next.failure) throw next.failure
        return fake.insights
      }
      case 'artifact_server_open_review':
        connected()
        if (fake.openFailure) throw fake.openFailure
        fake.windows.push({ projectId: String(args.projectId), artifactId: String(args.artifactId), title: String(args.title) })
        return null
      default:
        throw new Error(`unexpected command ${cmd}`)
    }
  })
  return fake
}

export function uninstallFakeTauri(): void {
  clearMocks()
}
