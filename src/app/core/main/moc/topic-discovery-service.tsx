'use client'

// Fork（almanac ALMNC-124）：主題發現的排程掃描。由 fork-services.tsx 掛一次，只在 V3 跑；
// 設定 > 夥伴打開開關後，每小時檢查一次，距離上次掃描超過一天就安靜地掃（沒找到不提示）。
import { useEffect } from 'react'
import { useUiV3 } from '@/lib/fork-ui'
import { scheduledScanDue, useTopicDiscoveryStore } from '@/lib/moc/topic-discovery-store'
import useSettingStore, { useSettingsHydrationStore } from '@/stores/setting'
import useVaultIndexStore from '@/stores/vault-index'

export const TOPIC_SCAN_CHECK_MS = 60 * 60 * 1000

/** 現在該不該跑排程掃描（筆記庫索引好了、開關開著、到期）。 */
export function shouldRunScheduledScan(now = Date.now()): boolean {
  const workspace = useSettingStore.getState().workspacePath
  if (!workspace || useVaultIndexStore.getState().status !== 'ready') return false
  const { scheduleEnabled, lastScanAt } = useTopicDiscoveryStore.getState()
  return scheduledScanDue(scheduleEnabled, lastScanAt[workspace], now)
}

export function TopicDiscoveryService() {
  const v3 = useUiV3()
  const ready = useSettingsHydrationStore(state => state.status === 'ready')
  const enabled = useTopicDiscoveryStore(state => state.scheduleEnabled)
  const workspace = useSettingStore(state => state.workspacePath)

  useEffect(() => {
    if (!v3 || !ready || !enabled) return
    const check = () => {
      if (!shouldRunScheduledScan()) return
      void import('@/lib/moc/topic-discovery-runtime').then(module => module.runTopicScan({ quiet: true }))
    }
    check()
    const timer = setInterval(check, TOPIC_SCAN_CHECK_MS)
    return () => clearInterval(timer)
  }, [v3, ready, enabled, workspace])

  return null
}
