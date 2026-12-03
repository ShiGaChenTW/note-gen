'use client'

// Fork（almanac ALMNC-120.3，設計規範 v1.1）：V3 右欄頂列，48px，貼齊視窗頂端，和側欄紅綠燈列同一條中線。
// 整列是拖曳區（data-tauri-drag-region）；按鈕群組標 ="false"，文字設 pointer-events-none，點到字也會落在拖曳區上。
// 左邊是麵包屑（筆記庫／資料夾），右邊是原本標題列右側的按鈕：外掛、側欄收起時的側欄開關與設定、中欄與右側欄開關、釘選、狀態。
import { Folder, PanelRight, SquarePen } from 'lucide-react'
import { useTranslations } from 'next-intl'
import AppStatus from '@/components/app-status'
import { PinToggle } from '@/components/pin-toggle'
import { PluginTitleBar } from '@/components/plugins/plugin-title-bar'
import { LeftSidebarToggleButton, SettingsButton, usePanelVisibility, wouldCauseLeftOnly, type PanelKey } from '@/components/shell-buttons'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import useArticleStore from '@/stores/article'
import { useDesktopOnboardingStore } from '@/stores/desktop-onboarding'
import { useSidebarStore } from '@/stores/sidebar'
import { ControlText } from './mark/control-text'
import { useVaultName } from './sidebar-v3/use-vault-name'

/** 側欄收起時頂列從視窗左緣開始，左側留給 macOS 紅綠燈的寬度。 */
export const V3_TRAFFIC_LIGHT_INSET_PX = 76

/** 目前筆記所在的資料夾（相對筆記庫）；沒有開檔或在根目錄時回傳空字串。 */
export function currentFolderName(activeFilePath: string | undefined): string {
  if (!activeFilePath) return ''
  const parts = activeFilePath.split('/').filter(Boolean)
  return parts.length > 1 ? parts[parts.length - 2] : ''
}

export function V3TopBar({ left, reserveTrafficLights }: { left: number, reserveTrafficLights: boolean }) {
  const t = useTranslations()
  const vaultName = useVaultName()
  const folder = currentFolderName(useArticleStore(state => state.activeFilePath))
  const { centerPanelVisible, rightSidebarVisible, leftSidebarVisible, toggleCenterPanel, toggleRightSidebar } = useSidebarStore()
  const visibility = usePanelVisibility()
  const blocked = (panel: PanelKey) => wouldCauseLeftOnly(visibility, panel)
  const showPracticeRecordTrigger = useDesktopOnboardingStore(state => state.attempt?.step === 'create-record')
  const centerLabel = t(centerPanelVisible ? 'navigation.hideCenterPanel' : 'navigation.showCenterPanel')
  const rightLabel = t(rightSidebarVisible ? 'navigation.hideRightSidebar' : 'navigation.showRightSidebar')

  return (
    <TooltipProvider>
      <div
        className="absolute top-0 right-0 z-30 flex h-12 items-center gap-2 border-b border-line bg-bg pr-2 select-none"
        style={{ left, paddingLeft: reserveTrafficLights ? V3_TRAFFIC_LIGHT_INSET_PX : 16 }}
        data-tauri-drag-region
        data-v3-top-bar
      >
        <nav aria-label={t('sidebarV3.breadcrumb')} className="pointer-events-none flex min-w-0 items-center gap-2 text-ui-meta text-muted-ink">
          <Folder className="size-4 shrink-0" aria-hidden />
          <span className="truncate">{vaultName}</span>
          {folder && <>
            <span aria-hidden>/</span>
            <span className="truncate font-medium text-ink">{folder}</span>
          </>}
        </nav>
        {showPracticeRecordTrigger && (
          <div className="shrink-0" data-tauri-drag-region="false">
            <ControlText setupCapturePath="/core/main" />
          </div>
        )}
        <div className="flex shrink-0 items-center" data-tauri-drag-region="false">
          <PluginTitleBar location="title-bar-left" />
        </div>
        <span className="min-w-6 flex-1 self-stretch" data-tauri-drag-region />
        <div className="flex shrink-0 items-center gap-0.5" data-tauri-drag-region="false">
          <PluginTitleBar location="title-bar-right" />
          {!leftSidebarVisible && <LeftSidebarToggleButton />}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={cn('h-8 w-8', blocked('center') && 'cursor-not-allowed opacity-50')}
                aria-label={centerLabel}
                aria-disabled={blocked('center') ? true : undefined}
                onClick={() => { if (!blocked('center')) toggleCenterPanel() }}
              >
                <SquarePen className={cn('h-4 w-4', !centerPanelVisible && 'opacity-30')} />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom"><p>{centerLabel}</p></TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={cn('h-8 w-8', blocked('right') && 'cursor-not-allowed opacity-50')}
                aria-label={rightLabel}
                aria-disabled={blocked('right') ? true : undefined}
                onClick={() => { if (!blocked('right')) toggleRightSidebar() }}
              >
                <PanelRight className={cn('h-4 w-4', !rightSidebarVisible && 'opacity-30')} />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom"><p>{rightLabel}</p></TooltipContent>
          </Tooltip>
          <PinToggle withTooltip />
          {!leftSidebarVisible && <SettingsButton />}
          <AppStatus />
        </div>
      </div>
    </TooltipProvider>
  )
}
