'use client'

// Fork: background services for the main window, mounted once from page.tsx
// so upstream files only carry a single mount point.
import { useEffect } from 'react'
import useSettingStore, { useSettingsHydrationStore } from '@/stores/setting'
import { startVaultIndex } from '@/lib/vault-index/service'
import { DailyNoteAutoOpen } from './daily-note-auto-open'
import { DailyNavShortcuts } from './daily/daily-nav-shortcuts'
import { ReminderService } from './daily/reminder-service'
import { LinkRewritePrompt } from './link-rewrite/link-rewrite-prompt'
import { AgentTaskService } from './agent-tasks/agent-task-service'
import { JobService } from './jobs/job-service'
import { HomeService } from './home/home-service'
import { ConversationSummaryDialog } from './conversation-summary/summary-dialog'
import { OrganizeService } from './organize/organize-service'
import { AnywhereService } from './anywhere/anywhere-service'
import { AppCommandService } from './app-commands/app-command-service'
import { RssService } from './rss/rss-service'
import { AlmanacSyncReloadService } from './almanac-sync-reload-service'
import { SourceArchiveService } from './decide/source-archive-service'
import { IdScanService } from './id-scan/id-scan-service'
import { ExploreService } from './moc/explore-service'
import { MocRebuildService } from './moc/moc-rebuild-service'
import { TopicDiscoveryService } from './moc/topic-discovery-service'
import { JournalDigestService } from './today-v3/journal-digest-service'
import { ProposalWindowBridge } from './decide/proposal-window-bridge'
import { isMainWindow } from '@/lib/window-role'

/**
 * F3: keep the vault index in sync with the active workspace.
 * Issue #75: wait for settings hydration, otherwise the default workspacePath ('')
 * starts an index of AppData/article that races the real workspace.
 */
function VaultIndexService() {
  const workspacePath = useSettingStore(state => state.workspacePath)
  const settingsReady = useSettingsHydrationStore(state => state.status !== 'loading')

  useEffect(() => {
    if (!settingsReady) return
    const controller = new AbortController()
    void startVaultIndex(workspacePath, controller.signal)
      .catch(error => console.error('[vault-index] failed to start:', error))
    return () => controller.abort()
  }, [settingsReady, workspacePath])

  return null
}

export function ForkServices() {
  // Fork（almanac ALMNC-122.12）：背景服務（索引、RSS、夥伴與工作排程、同步後重讀…）只在主視窗跑一份；
  // 其他視窗就算載入到這裡（例如將來的 /core 子視窗）也不啟動，避免同一件事做兩次。
  if (!isMainWindow()) return null
  return (
    <>
      <VaultIndexService />
      <DailyNoteAutoOpen />
      <DailyNavShortcuts />
      <ReminderService />
      <LinkRewritePrompt />
      <AgentTaskService />
      <OrganizeService />
      <JobService />
      <HomeService />
      <ConversationSummaryDialog />
      <AnywhereService />
      <AppCommandService />
      <RssService />
      <AlmanacSyncReloadService />
      <SourceArchiveService />
      <IdScanService />
      <MocRebuildService />
      <ExploreService />
      {/* Fork（almanac ALMNC-124）：主題發現的排程掃描（V3、設定開啟時） */}
      <TopicDiscoveryService />
      <JournalDigestService />
      <ProposalWindowBridge />
    </>
  )
}
