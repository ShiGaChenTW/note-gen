// Fork（almanac ALMNC-121）：Artifact Server 的設定與 API 金鑰。
// - 位址存在 store.json 的 artifactServerSettings（只在這台電腦；設定同步排除，見 src/config/sync-exclusions.ts）。
// - API 金鑰只進系統安全儲存（macOS 鑰匙圈；其他平台是 keyring），沿用自架同步的 self_hosted_secure_* 指令，
//   不寫進設定檔、不進 log、不出現在錯誤訊息。
// - 讀寫都經過 ArtifactServerPorts；測試用 configureArtifactServerPorts 換成記憶體裡的實作（不 mock 模組）。
import type { FetchLike } from './client'
import { isValidArtifactServerKey, normalizeArtifactServerUrl, ArtifactServerError } from './client'

export const ARTIFACT_SERVER_SETTINGS_KEY = 'artifactServerSettings'
/** 安全儲存裡的名稱（Rust 端會再加上 self-hosted-sync. 前綴）。 */
export const ARTIFACT_SERVER_SECRET_KEY = 'artifact-server.api-key'

export interface ArtifactServerSettings {
  /** 空字串代表還沒設定。 */
  baseUrl: string
}

export interface ArtifactServerPorts {
  readSettings: () => Promise<unknown>
  writeSettings: (settings: ArtifactServerSettings) => Promise<void>
  readSecret: () => Promise<string | null>
  writeSecret: (value: string) => Promise<void>
  deleteSecret: () => Promise<void>
  fetch: () => Promise<FetchLike>
  openWindow: (options: { label: string, url: string, title: string }) => Promise<void>
}

let override: Partial<ArtifactServerPorts> | null = null

/** 測試用：換掉部分或全部的 I/O；傳 null 回到 App 的實作。 */
export function configureArtifactServerPorts(ports: Partial<ArtifactServerPorts> | null): void {
  override = ports
}

async function tauriStore() {
  const { Store } = await import('@tauri-apps/plugin-store')
  return Store.load('store.json')
}

async function invokeSecure<T>(command: string, args: Record<string, string>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<T>(command, args)
}

const defaultPorts: ArtifactServerPorts = {
  readSettings: async () => (await tauriStore()).get(ARTIFACT_SERVER_SETTINGS_KEY),
  writeSettings: async (settings) => {
    const store = await tauriStore()
    await store.set(ARTIFACT_SERVER_SETTINGS_KEY, settings)
    await store.save()
  },
  readSecret: () => invokeSecure<string | null>('self_hosted_secure_get', { key: ARTIFACT_SERVER_SECRET_KEY }),
  writeSecret: (value) => invokeSecure<void>('self_hosted_secure_set', { key: ARTIFACT_SERVER_SECRET_KEY, value }),
  deleteSecret: () => invokeSecure<void>('self_hosted_secure_delete', { key: ARTIFACT_SERVER_SECRET_KEY }),
  fetch: async () => (await import('@tauri-apps/plugin-http')).fetch as unknown as FetchLike,
  openWindow: async ({ label, url, title }) => {
    // 審閱頁設了 frame-ancestors 'none'，只能頂層開；用獨立視窗，不給任何 capability（label 不在 capabilities 名單裡）。
    const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow')
    // 同一個 Artifact 已經開著就叫到前面（審閱頁自己可以重新整理、切版本），不重複開。
    const existing = await WebviewWindow.getByLabel(label)
    if (existing) {
      await existing.unminimize()
      await existing.setFocus()
      return
    }
    await new Promise<void>((resolve, reject) => {
      const window = new WebviewWindow(label, { url, title, width: 1200, height: 860, center: true, focus: true })
      void window.once('tauri://created', () => resolve())
      void window.once('tauri://error', () => reject(new Error('review window could not be created')))
    })
  },
}

export function artifactServerPorts(): ArtifactServerPorts {
  return { ...defaultPorts, ...override }
}

export function normalizeArtifactServerSettings(saved: unknown): ArtifactServerSettings {
  const value = saved && typeof saved === 'object' ? (saved as Record<string, unknown>).baseUrl : undefined
  const baseUrl = typeof value === 'string' ? normalizeArtifactServerUrl(value) : null
  return { baseUrl: baseUrl ?? '' }
}

export interface LoadedArtifactServerConfig {
  settings: ArtifactServerSettings
  hasKey: boolean
}

export async function loadArtifactServerConfig(ports = artifactServerPorts()): Promise<LoadedArtifactServerConfig> {
  const settings = normalizeArtifactServerSettings(await ports.readSettings())
  // 沒設定位址就不碰鑰匙圈，免得沒用這個功能的人每次打開總覽都被問鑰匙圈權限
  if (!settings.baseUrl) return { settings, hasKey: false }
  const secret = await ports.readSecret()
  return { settings, hasKey: typeof secret === 'string' && secret.length > 0 }
}

/** 存位址（必填）與金鑰（有填才換）。金鑰只交給安全儲存，設定檔裡只有位址。 */
export async function saveArtifactServerConfig(
  input: { baseUrl: string, apiKey?: string },
  ports = artifactServerPorts(),
): Promise<ArtifactServerSettings> {
  const baseUrl = normalizeArtifactServerUrl(input.baseUrl)
  if (baseUrl === null) throw new ArtifactServerError('invalidUrl')
  const apiKey = input.apiKey?.trim() ?? ''
  if (apiKey && !isValidArtifactServerKey(apiKey)) throw new ArtifactServerError('invalidKey')
  if (apiKey) await ports.writeSecret(apiKey)
  const settings: ArtifactServerSettings = { baseUrl }
  await ports.writeSettings(settings)
  return settings
}
