import { fetch as httpFetch } from '@tauri-apps/plugin-http'
import { Store } from '@tauri-apps/plugin-store'

import type {
  ConfigCenterConfigKey,
  ConfigCenterEntry,
  ConfigCenterFetchResult,
  ConfigCenterManifest,
} from './types'

const CONFIG_CENTER_SCHEMA_VERSION = 1
const CONFIG_CENTER_MANIFEST_URL = 'https://download.notegen.top/config/v1/config-manifest.json'
const CONFIG_CENTER_MODEL_POLICY_URL = 'https://download.notegen.top/config/v1/notegen-model-policy.json'
const CONFIG_CENTER_MANIFEST_TIMEOUT_MS = 3000
const CONFIG_CENTER_CONFIG_TIMEOUT_MS = 5000

type HttpFetchOptions = NonNullable<Parameters<typeof httpFetch>[1]>

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isVersionCode(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isValidUrl(value: unknown): value is string {
  if (!isNonEmptyString(value)) {
    return false
  }

  try {
    new URL(value)
    return true
  } catch {
    return false
  }
}

function normalizeManifestEntry(value: unknown): ConfigCenterEntry | null {
  if (!isRecord(value) || !isVersionCode(value.versionCode) || !isValidUrl(value.url)) {
    return null
  }

  return {
    versionCode: value.versionCode,
    versionName: isNonEmptyString(value.versionName) ? value.versionName.trim() : undefined,
    url: value.url.trim(),
  }
}

function normalizeManifest(payload: unknown): ConfigCenterManifest | null {
  if (!isRecord(payload) || payload.schemaVersion !== CONFIG_CENTER_SCHEMA_VERSION || !isRecord(payload.configs)) {
    return null
  }

  return {
    schemaVersion: CONFIG_CENTER_SCHEMA_VERSION,
    updatedAt: isNonEmptyString(payload.updatedAt) ? payload.updatedAt.trim() : undefined,
    configs: {
      providerTemplates: normalizeManifestEntry(payload.configs.providerTemplates) ?? undefined,
      providerTemplatesChina: normalizeManifestEntry(payload.configs.providerTemplatesChina) ?? undefined,
      noteGenDefaultModels: normalizeManifestEntry(payload.configs.noteGenDefaultModels) ?? undefined,
      noteGenModelPolicy: normalizeManifestEntry(payload.configs.noteGenModelPolicy) ?? undefined,
      recommendedSkills: normalizeManifestEntry(payload.configs.recommendedSkills) ?? undefined,
    },
  }
}

export async function fetchWithTimeout(
  url: string,
  init: HttpFetchOptions,
  timeoutMs: number,
): Promise<Awaited<ReturnType<typeof httpFetch>>> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  let timeoutId: ReturnType<typeof setTimeout> | undefined

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      controller?.abort()
      reject(new Error(`Request timed out after ${timeoutMs}ms: ${url}`))
    }, timeoutMs)
  })

  try {
    const options = {
      ...init,
      signal: controller?.signal,
      timeout: timeoutMs,
    } as HttpFetchOptions

    return await Promise.race([httpFetch(url, options), timeoutPromise])
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId)
    }
  }
}

async function fetchJson(url: string, timeoutMs: number, refresh = false): Promise<unknown> {
  const response = await fetchWithTimeout(url, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      ...(refresh ? { 'Cache-Control': 'no-cache' } : {}),
    },
  } as HttpFetchOptions, timeoutMs)

  if (!response.ok) {
    throw new Error(`Config center request failed: ${response.status} ${response.statusText}`)
  }

  const payload = await response.json() as unknown
  if (!isRecord(payload)) {
    throw new Error(`Config center returned invalid JSON payload: ${url}`)
  }

  return payload
}

/** Shared with the NewAPI policy synchronizer; quota refresh does not depend on a manifest version. */
export async function fetchNoteGenModelPolicy(): Promise<unknown> {
  // Fork（almanac ALMNC-103）：和其他設定一樣要明確開啟才連線；回 null 時呼叫端沿用快取或內建政策。
  if (!(await isConfigCenterEnabled())) return null
  return fetchJson(CONFIG_CENTER_MODEL_POLICY_URL, CONFIG_CENTER_CONFIG_TIMEOUT_MS, true)
}

export async function fetchConfigCenterManifest(): Promise<ConfigCenterManifest> {
  const payload = await fetchJson(CONFIG_CENTER_MANIFEST_URL, CONFIG_CENTER_MANIFEST_TIMEOUT_MS)
  const manifest = normalizeManifest(payload)

  if (!manifest) {
    throw new Error('Config center manifest is invalid')
  }

  return manifest
}

/**
 * Fork (#16)：設定中心預設不連線（打 download.notegen.top，3 秒逾時，fork 用不到）。
 * 在 store.json 設 `upstreamConfigCenterEnabled: true` 才會連。
 * 回傳 not-modified，呼叫端就沿用快取或內建設定。
 */
async function isConfigCenterEnabled(): Promise<boolean> {
  const store = await Store.load('store.json')
  return (await store.get<boolean>('upstreamConfigCenterEnabled')) === true
}

export async function fetchConfigCenterConfig(
  configKey: ConfigCenterConfigKey,
  cachedVersionCode?: number | null,
): Promise<ConfigCenterFetchResult> {
  if (!(await isConfigCenterEnabled())) return { status: 'not-modified' }
  const manifest = await fetchConfigCenterManifest()
  const entry = manifest.configs[configKey]

  if (!entry) {
    throw new Error(`Config center manifest is missing ${configKey}`)
  }

  if (isVersionCode(cachedVersionCode) && entry.versionCode <= cachedVersionCode) {
    return {
      status: 'not-modified',
    }
  }

  const payload = await fetchJson(entry.url, CONFIG_CENTER_CONFIG_TIMEOUT_MS)

  return {
    status: 'updated',
    versionCode: entry.versionCode,
    versionName: entry.versionName,
    payload,
  }
}
