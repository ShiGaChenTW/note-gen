// Fork（almanac ALMNC-124）：主題發現的本機狀態——放棄指紋分筆記庫記、排程預設關閉、到期判斷。
import { beforeEach, describe, expect, it, vi } from 'vitest'

// 持久化用的 localStorage（unit 專案跑在 node，沒有可用的 localStorage；zustand persist 讀全域 localStorage）
const memory = new Map<string, string>()
const storage = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => { memory.set(key, value) },
  removeItem: (key: string) => { memory.delete(key) },
}
vi.stubGlobal('localStorage', storage)
vi.stubGlobal('window', { localStorage: storage })

const { scheduledScanDue, TOPIC_SCAN_INTERVAL_MS, useTopicDiscoveryStore } = await import('./topic-discovery-store')

beforeEach(() => {
  useTopicDiscoveryStore.setState({ dismissed: {}, scheduleEnabled: false, lastScanAt: {} })
})

describe('useTopicDiscoveryStore', () => {
  it('排程掃描預設關閉', () => {
    expect(useTopicDiscoveryStore.getInitialState().scheduleEnabled).toBe(false)
  })

  it('放棄的指紋分筆記庫記、不重複，復原會拿掉', () => {
    const store = useTopicDiscoveryStore.getState()
    store.dismiss('/vault-a', 'f1')
    store.dismiss('/vault-a', 'f1')
    store.dismiss('/vault-b', 'f2')
    expect(useTopicDiscoveryStore.getState().dismissed).toEqual({ '/vault-a': ['f1'], '/vault-b': ['f2'] })
    useTopicDiscoveryStore.getState().undismiss('/vault-a', 'f1')
    expect(useTopicDiscoveryStore.getState().dismissed['/vault-a']).toEqual([])
    expect(useTopicDiscoveryStore.getState().dismissed['/vault-b']).toEqual(['f2'])
  })

  it('存進 localStorage（重開 App 還記得）', () => {
    useTopicDiscoveryStore.getState().dismiss('/vault-a', 'f9')
    expect(memory.get('almanac-topic-discovery-v1')).toContain('f9')
  })

  it('開關與上次掃描時間', () => {
    useTopicDiscoveryStore.getState().setScheduleEnabled(true)
    useTopicDiscoveryStore.getState().markScanned('/vault-a', 123)
    expect(useTopicDiscoveryStore.getState()).toMatchObject({ scheduleEnabled: true, lastScanAt: { '/vault-a': 123 } })
  })
})

describe('scheduledScanDue', () => {
  const now = 10 * TOPIC_SCAN_INTERVAL_MS
  it('關閉時永遠不跑', () => {
    expect(scheduledScanDue(false, undefined, now)).toBe(false)
    expect(scheduledScanDue(false, 0, now)).toBe(false)
  })

  it('開啟後：沒掃過就跑；未滿一天不跑；滿一天再跑', () => {
    expect(scheduledScanDue(true, undefined, now)).toBe(true)
    expect(scheduledScanDue(true, now - TOPIC_SCAN_INTERVAL_MS + 1, now)).toBe(false)
    expect(scheduledScanDue(true, now - TOPIC_SCAN_INTERVAL_MS, now)).toBe(true)
  })
})
