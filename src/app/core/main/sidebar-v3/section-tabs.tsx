'use client'

// Fork（almanac ALMNC-20）：整合進同一個導覽項的頁面之間的分頁切換（收集｜Inbox、整理底下的各工具）。
// 收集與提示詞庫仍是全頁覆蓋層，切換只是開另一頁（互斥由 linkExclusiveOverlays 處理）；
// 整理的其他工具在工作台的整理分頁裡（ALMNC-119.6）。只在 v3 顯示。
import { Count } from '@/components/v3/count'
import { Segmented } from '@/components/v3/segmented'
import { useTranslations } from 'next-intl'
import { useUiV3 } from '@/lib/fork-ui'
import { useInboxPendingCount } from '@/lib/inbox/use-inbox-pending'
import { useOrganizeTools } from '@/lib/sidebar-v3/knowledge'
import useCollectStore from '@/stores/collect'
import useInboxStore from '@/stores/inbox'
import usePromptLibraryStore from '@/stores/prompt-library'
import type { CollectTab } from '@/lib/sidebar-v3/nav'
import { useKnowledgeTabs } from './use-knowledge-tabs'

interface TabItem<K extends string> {
  key: K
  label: string
  badge?: number
  onSelect: () => void
}

function Tabs<K extends string>({ label, items, active }: { label: string, items: TabItem<K>[], active: K }) {
  return (
    <Segmented
      kind="tabs"
      className="[&>button]:text-ui-compact"
      label={label}
      value={active}
      onChange={key => items.find(item => item.key === key)?.onSelect()}
      items={items.map(({ key, label, badge }) => ({
        value: key,
        label: <>{label}{badge !== undefined && <Count value={badge} />}</>,
      }))}
    />
  )
}

/** 收集頁頁首：收集｜Inbox。 */
export function CollectTabs({ active }: { active: CollectTab }) {
  const t = useTranslations('sidebarV3.tabs')
  const isV3 = useUiV3()
  const inboxCount = useInboxPendingCount()
  if (!isV3) return null
  return (
    <Tabs
      label={t('collectGroup')}
      active={active}
      items={[
        { key: 'collect', label: t('collect'), onSelect: () => useCollectStore.getState().show() },
        { key: 'inbox', label: t('inbox'), badge: inboxCount, onSelect: () => useInboxStore.getState().show() },
      ]}
    />
  )
}

/**
 * 整理分頁的工具：時間軸｜畫布｜標籤｜提示詞，加上大綱與外掛視圖。提示詞庫是自己的頁，切過去仍留在同一組分頁；
 * 從提示詞庫切到其他工具會回到工作台的整理分頁。
 */
export function OrganizeTabs({ active }: { active: string }) {
  const t = useTranslations('sidebarV3.tabs')
  const isV3 = useUiV3()
  const tabs = useKnowledgeTabs()
  if (!isV3) return null
  const show = useOrganizeTools.getState().show
  return (
    <Tabs
      label={t('knowledgeGroup')}
      active={active}
      items={tabs.map(tab => ({
        key: tab.id,
        label: tab.kind === 'plugin' ? tab.title ?? tab.id : t(tab.id),
        onSelect: tab.id === 'prompts' ? () => usePromptLibraryStore.getState().show() : () => show(tab.id),
      }))}
    />
  )
}
