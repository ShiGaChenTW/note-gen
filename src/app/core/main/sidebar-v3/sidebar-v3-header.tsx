'use client'

// Fork（almanac ALMNC-120.3，設計規範 v1.1）：V3 側欄頂端，從視窗上緣開始。
// 第一列 48px 是拖曳區：macOS 左側留 76px 給紅綠燈（tauri.conf.json 的 trafficLightPosition 讓它們垂直置中在這列），右側是搜尋與收合。
// 第二列 48px 是字標與筆記庫切換，第三列是整寬的「＋ 新增資料源」主要按鈕（從原本的標題列搬來）。
// 列裡的按鈕一律標 data-tauri-drag-region="false"，其他地方整列都能拖動視窗。
import { ChevronDown, Search } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { AlmanacWordmark } from '@/components/almanac-wordmark'
import { LeftSidebarToggleButton } from '@/components/shell-buttons'
import { useV3MacFrame } from '@/components/title-bar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useAnywhereStore } from '@/lib/anywhere/store'
import { cn } from '@/lib/utils'
import { useSettingsDialogStore } from '@/stores/settings-dialog'
import { UnifiedRecordButton } from '../mark/unified-record-dialog'
import { useVaultName } from './use-vault-name'

const ICON_BUTTON = 'grid size-7 shrink-0 cursor-pointer place-items-center rounded-(--r-ctl) text-muted-ink outline-none hover:bg-hover hover:text-ink focus-visible:ring-1 focus-visible:ring-ink/60'
const ADD_SOURCE = 'h-8 w-full justify-center gap-1.5 rounded-(--r-ctl) border-0 bg-brand text-ui-compact font-semibold text-brand-ink shadow-none hover:bg-brand hover:text-brand-ink hover:brightness-110'

export function SidebarV3Header() {
  const t = useTranslations('sidebarV3')
  const macFrame = useV3MacFrame()
  const vaultName = useVaultName()
  const openSettings = useSettingsDialogStore(state => state.openSettings)
  return (
    <div className="shrink-0" data-sidebar-brand>
      <div
        className={cn('flex h-12 items-center gap-1 pr-3 select-none', macFrame ? 'pl-[76px]' : 'pl-4')}
        data-tauri-drag-region
        data-sidebar-chrome
      >
        <span className="flex-1 self-stretch" data-tauri-drag-region />
        <div className="flex items-center gap-1" data-tauri-drag-region="false">
          <button
            type="button"
            aria-label={t('search')}
            title={t('search')}
            onClick={() => useAnywhereStore.getState().setPaletteOpen(true)}
            className={ICON_BUTTON}
          >
            <Search className="size-4" aria-hidden />
          </button>
          <TooltipProvider>
            <LeftSidebarToggleButton className="size-7 rounded-(--r-ctl)" />
          </TooltipProvider>
        </div>
      </div>
      <div className="flex h-12 items-center px-3" data-tauri-drag-region>
        <button
          type="button"
          aria-label={t('switchVault', { name: vaultName })}
          title={t('switchVault', { name: vaultName })}
          onClick={() => openSettings('file')}
          data-tauri-drag-region="false"
          className="flex h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-(--r-ctl) px-2 text-left outline-none hover:bg-hover focus-visible:ring-1 focus-visible:ring-ink/60"
        >
          <AlmanacWordmark className="h-[13px] text-ink" />
          <span className="min-w-0 flex-1 truncate text-ui-meta text-muted-ink">{vaultName}</span>
          <ChevronDown className="size-4 shrink-0 text-muted-ink" aria-hidden />
        </button>
      </div>
      <div id="onboarding-target-record-toolbar" className="px-3 pb-3" data-tauri-drag-region="false">
        <UnifiedRecordButton target="source" block buttonClassName={ADD_SOURCE} />
      </div>
    </div>
  )
}
