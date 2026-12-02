'use client'

// Fork（almanac ALMNC-113.2）：今日誌整理的背景觸發。由 fork-services.tsx 掛一次（不跟著總覽開關）。
// 當天日誌筆記存檔（索引裡的修改時間變新）後停 2 分鐘沒再改，就請指揮官重新整理一次；
// 啟動時第一次看到的修改時間只當基準，不觸發——打開 App、打開總覽都不會重跑。
import { useEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { agentDisplayName } from '@/lib/agents/display'
import { dailyNotePath } from '@/lib/daily/format'
import { useUiV3 } from '@/lib/fork-ui'
import { createSaveDebouncer } from '@/lib/overview/journal-digest'
import useJournalDigestStore, { type DigestLabels } from '@/lib/overview/journal-digest-store'
import useDailySettingsStore from '@/stores/daily-settings'
import useSettingStore, { useSettingsHydrationStore } from '@/stores/setting'
import useVaultIndexStore from '@/stores/vault-index'

/** 工作台提案卡「來自…」：本名 · 指揮官 · 今日誌整理。 */
export function useDigestLabels(): DigestLabels {
  const roles = useTranslations('agents.roles')
  const t = useTranslations('todayV3.digest')
  return {
    origin: commander => [commander.name ? agentDisplayName({ name: commander.name, role: 'commander' }, roles) : roles('commander'), t('label')].join(' · '),
  }
}

export function JournalDigestService() {
  const v3 = useUiV3()
  const ready = useSettingsHydrationStore(state => state.status === 'ready')
  const workspace = useSettingStore(state => state.workspacePath)
  const currentLabels = useDigestLabels()
  const labels = useRef(currentLabels)
  useEffect(() => { labels.current = currentLabels })

  useEffect(() => {
    if (!v3 || !ready) return
    void useDailySettingsStore.getState().initSettings()
    const debouncer = createSaveDebouncer(() => void useJournalDigestStore.getState().refresh({ labels: labels.current, auto: true }))
    const seen = new Map<string, number>()
    const check = () => {
      const { dailyFolder, dailyPattern } = useDailySettingsStore.getState()
      const path = dailyNotePath(new Date(), dailyFolder, dailyPattern)
      const mtime = useVaultIndexStore.getState().notes.get(path)?.mtime ?? 0
      if (!mtime) return
      const previous = seen.get(path)
      seen.set(path, mtime)
      if (previous !== undefined && mtime > previous) debouncer.notify()
    }
    check()
    const unsubscribe = useVaultIndexStore.subscribe(check)
    return () => {
      unsubscribe()
      debouncer.cancel()
    }
  }, [v3, ready, workspace])

  return null
}
