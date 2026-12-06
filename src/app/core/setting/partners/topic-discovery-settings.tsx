'use client'

// Fork（almanac ALMNC-124）：設定 > 夥伴的「主題發現」排程開關（預設關閉）；樣式照同頁的自動整理、自動接受。
import { useTranslations } from 'next-intl'
import { Switch } from '@/components/ui/switch'
import { useUiV3 } from '@/lib/fork-ui'
import { useTopicDiscoveryStore } from '@/lib/moc/topic-discovery-store'

export function TopicDiscoverySettings() {
  const v3 = useUiV3()
  const t = useTranslations('topicDiscovery.settings')
  const enabled = useTopicDiscoveryStore(state => state.scheduleEnabled)
  const setEnabled = useTopicDiscoveryStore(state => state.setScheduleEnabled)
  if (!v3) return null
  return (
    <div className="flex items-start justify-between gap-4 rounded-md border p-4">
      <div>
        <label htmlFor="topic-discovery-schedule" className="text-sm font-medium">{t('schedule')}</label>
        <p id="topic-discovery-schedule-desc" className="mt-1 text-sm text-muted-foreground">{t('scheduleDesc')}</p>
      </div>
      <Switch id="topic-discovery-schedule" aria-describedby="topic-discovery-schedule-desc" checked={enabled}
        onCheckedChange={next => setEnabled(next)} />
    </div>
  )
}
