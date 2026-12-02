// Fork (#16)：上游的設定中心與儲存後自動向量，預設都不對外連線。
import { readFileSync, readdirSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const storeValues = new Map<string, unknown>()
const httpFetch = vi.fn()
vi.mock('@tauri-apps/plugin-store', () => ({
  Store: { load: async () => ({ get: async (key: string) => storeValues.get(key), set: async () => {}, save: async () => {} }) },
}))
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: httpFetch }))

const { fetchConfigCenterConfig, fetchNoteGenModelPolicy } = await import('@/lib/config-center/client')

beforeEach(() => {
  storeValues.clear()
  httpFetch.mockReset()
})

describe('設定中心預設不連線', () => {
  it.each([undefined, false, 'true'])('模型政策在旗標為 %s 時完全不發請求', async (enabled) => {
    storeValues.set('upstreamConfigCenterEnabled', enabled)
    await expect(fetchNoteGenModelPolicy()).resolves.toBeNull()
    expect(httpFetch).not.toHaveBeenCalled()
  })

  it('明確開啟設定中心後仍可更新模型政策', async () => {
    storeValues.set('upstreamConfigCenterEnabled', true)
    const policy = { schemaVersion: 1 }
    httpFetch.mockResolvedValue(new Response(JSON.stringify(policy)))
    await expect(fetchNoteGenModelPolicy()).resolves.toEqual(policy)
    expect(httpFetch).toHaveBeenCalledOnce()
  })

  it('沒有開啟旗標時回傳 not-modified，完全不發請求', async () => {
    await expect(fetchConfigCenterConfig('noteGenModelPolicy')).resolves.toEqual({ status: 'not-modified' })
    await expect(fetchConfigCenterConfig('providerTemplates', 3)).resolves.toEqual({ status: 'not-modified' })
    expect(httpFetch).not.toHaveBeenCalled()
  })

  it('旗標不是 true 時（false、字串）一樣不連線', async () => {
    storeValues.set('upstreamConfigCenterEnabled', 'true')
    await fetchConfigCenterConfig('noteGenDefaultModels')
    storeValues.set('upstreamConfigCenterEnabled', false)
    await fetchConfigCenterConfig('noteGenDefaultModels')
    expect(httpFetch).not.toHaveBeenCalled()
  })

  it('upstreamConfigCenterEnabled 為 true 才會抓清單', async () => {
    storeValues.set('upstreamConfigCenterEnabled', true)
    httpFetch.mockRejectedValue(new Error('offline'))
    await expect(fetchConfigCenterConfig('noteGenModelPolicy')).rejects.toThrow()
    expect(httpFetch).toHaveBeenCalledTimes(1)
    expect(String(httpFetch.mock.calls[0][0])).toContain('config-manifest.json')
  })
})

describe('fork 發行設定', () => {
  it('桌面與行動版皆未註冊上游統計命令', () => {
    for (const entry of ['main.rs', 'lib.rs']) {
      const source = readFileSync(new URL(`../src-tauri/src/${entry}`, import.meta.url), 'utf8')
      expect(source, entry).not.toMatch(/track_analytics_event|\bmod analytics\b/)
    }
  })

  it('Tauri 基礎設定與所有平台覆寫皆未設定更新來源', () => {
    const directory = new URL('../src-tauri/', import.meta.url)
    const configs = readdirSync(directory).filter(file => /^tauri(?:\..+)?\.conf\.json$/.test(file))
    expect(configs).toContain('tauri.conf.json')
    for (const file of configs) {
      const config = JSON.parse(readFileSync(new URL(file, directory), 'utf8'))
      expect(config.plugins?.updater?.endpoints ?? [], file).toEqual([])
    }
  })
})

describe('原始碼裡的上游網域（ALMNC-103）', () => {
  const root = new URL('../', import.meta.url)
  const listSources = (directory: string): string[] =>
    readdirSync(new URL(directory, root), { withFileTypes: true }).flatMap(entry => {
      const path = `${directory}${entry.name}`
      if (entry.isDirectory()) return listSources(`${path}/`)
      return /\.(ts|tsx|js|mjs|rs|json)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : []
    })
  const files = [
    ...listSources('src/'),
    ...listSources('src-tauri/src/'),
    ...readdirSync(new URL('src-tauri/', root)).filter(file => file.endsWith('.json')).map(file => `src-tauri/${file}`),
  ]
  const filesMentioning = (domain: string) =>
    files.filter(path => readFileSync(new URL(path, root), 'utf8').toLowerCase().includes(domain)).sort()

  it('analytics.notegen.top 完全不出現', () => {
    expect(filesMentioning('analytics.notegen.top')).toEqual([])
  })

  // 新增任何一處都要先確認它不會在啟動時、未經同意就連線，再改這份清單。
  it('download.notegen.top 只出現在需要使用者同意或操作的地方', () => {
    expect(filesMentioning('download.notegen.top')).toEqual([
      'src-tauri/src/plugins.rs', // 外掛市集：開市集頁，或裝過市集外掛後檢查撤銷
      'src/app/core/setting/plugins/plugin-display.ts', // 只比對套件網址
      'src/lib/config-center/client.ts', // 受 upstreamConfigCenterEnabled 控制
      'src/lib/plugins/internal-types.ts', // 型別
    ])
  })
})
