'use client'

// Fork（almanac ALMNC-120.3，設計規範 v1.1）：V3 側欄頂端，從視窗上緣開始。
// 第一列 48px 是拖曳區：macOS 左側留 76px 給紅綠燈（tauri.conf.json 的 trafficLightPosition 讓它們垂直置中在這列），右側是搜尋與收合。
// 第二列 48px 只顯示軟體字標（2026-12-03 Scott：拿掉筆記庫切換鈕與整寬的「新增資料源」鈕；
// 筆記庫從狀態列切換，新增資料源走底部輸入列與側欄底部「＋」選單）。
// 列裡的按鈕一律標 data-tauri-drag-region="false"，其他地方整列都能拖動視窗。
import { Search } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { AlmanacWordmark } from '@/components/almanac-wordmark'
import { LeftSidebarToggleButton } from '@/components/shell-buttons'
import { useV3MacFrame } from '@/components/title-bar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useAnywhereStore } from '@/lib/anywhere/store'
import { cn } from '@/lib/utils'

const ICON_BUTTON = 'grid size-7 shrink-0 cursor-pointer place-items-center rounded-(--r-ctl) text-muted-ink outline-none hover:bg-hover hover:text-ink focus-visible:ring-1 focus-visible:ring-ink/60'

export function SidebarV3Header() {
  const t = useTranslations('sidebarV3')
  const macFrame = useV3MacFrame()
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
      <div className="flex h-12 items-center px-5 select-none" data-tauri-drag-region data-sidebar-wordmark>
        <AlmanacWordmark className="pointer-events-none h-[13px] text-ink" />
      </div>
    </div>
  )
}
