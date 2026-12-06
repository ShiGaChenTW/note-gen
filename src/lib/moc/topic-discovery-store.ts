// Fork（almanac ALMNC-124）：主題發現的本機狀態——放棄過的指紋（每個筆記庫各自記）、排程掃描開關（預設關閉）、上次掃描時間。
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/** 排程掃描的間隔：一天一次。 */
export const TOPIC_SCAN_INTERVAL_MS = 24 * 60 * 60 * 1000

interface TopicDiscoveryState {
  /** 筆記庫路徑 → 放棄過的指紋。 */
  dismissed: Record<string, string[]>
  scheduleEnabled: boolean
  /** 筆記庫路徑 → 上次掃描時間（毫秒）。 */
  lastScanAt: Record<string, number>
  dismiss: (workspace: string, fingerprint: string) => void
  undismiss: (workspace: string, fingerprint: string) => void
  setScheduleEnabled: (enabled: boolean) => void
  markScanned: (workspace: string, at: number) => void
}

export const useTopicDiscoveryStore = create<TopicDiscoveryState>()(persist(set => ({
  dismissed: {},
  scheduleEnabled: false,
  lastScanAt: {},
  dismiss: (workspace, fingerprint) => set(state => {
    const list = state.dismissed[workspace] ?? []
    return list.includes(fingerprint) ? state : { dismissed: { ...state.dismissed, [workspace]: [...list, fingerprint] } }
  }),
  undismiss: (workspace, fingerprint) => set(state => ({
    dismissed: { ...state.dismissed, [workspace]: (state.dismissed[workspace] ?? []).filter(entry => entry !== fingerprint) },
  })),
  setScheduleEnabled: enabled => set({ scheduleEnabled: enabled }),
  markScanned: (workspace, at) => set(state => ({ lastScanAt: { ...state.lastScanAt, [workspace]: at } })),
}), { name: 'almanac-topic-discovery-v1' }))

/** 排程是否該跑：開了、而且距離上次掃描超過間隔。 */
export function scheduledScanDue(enabled: boolean, lastScanAt: number | undefined, now: number, interval = TOPIC_SCAN_INTERVAL_MS): boolean {
  return enabled && (lastScanAt === undefined || now - lastScanAt >= interval)
}
