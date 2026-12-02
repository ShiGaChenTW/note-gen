'use client'

// Fork（almanac ALMNC-104.2）：設定 › 外觀 › 側欄樣式（只在 V3 桌面版顯示）。
import { useTranslations } from 'next-intl'
import { PanelLeft } from 'lucide-react'
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@/components/ui/item'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { AVAILABLE_SIDEBAR_STYLES, SIDEBAR_STYLES, useSidebarStyleStore, type SidebarStyle } from '@/stores/sidebar-style'

export function SidebarStyleSettings() {
  const t = useTranslations('settings.general.interface.sidebarStyle')
  const style = useSidebarStyleStore(state => state.style)
  const setStyle = useSidebarStyleStore(state => state.setStyle)

  return (
    <Item variant="outline">
      <ItemMedia variant="icon"><PanelLeft /></ItemMedia>
      <ItemContent>
        <ItemTitle>{t('title')}</ItemTitle>
        <ItemDescription>{t('desc')}</ItemDescription>
      </ItemContent>
      <ItemActions className="basis-full sm:ml-auto sm:basis-auto">
        <ToggleGroup
          type="single"
          variant="outline"
          value={style}
          onValueChange={(value) => { if (value) setStyle(value as SidebarStyle) }}
          aria-label={t('title')}
          className="w-full sm:w-auto"
        >
          {SIDEBAR_STYLES.map(option => (
            <ToggleGroupItem key={option} value={option} disabled={!AVAILABLE_SIDEBAR_STYLES.includes(option)} className="flex-1 sm:flex-none">
              {t(`options.${option}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </ItemActions>
    </Item>
  )
}
