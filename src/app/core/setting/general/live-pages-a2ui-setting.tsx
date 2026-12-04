'use client'

// Fork（almanac ALMNC-109）：A2UI 即時頁面實驗開關（預設關）。只有 V3 桌面版才顯示。
import { FlaskConical } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Switch } from '@/components/ui/switch'
import { useLivePagesA2uiSupported } from '@/lib/live-pages-a2ui/availability'
import useSettingStore from '@/stores/setting'

export function LivePagesA2uiSetting() {
  const t = useTranslations('livePagesA2ui')
  const supported = useLivePagesA2uiSupported()
  const enabled = useSettingStore(state => state.almanacLivePagesA2uiV1)
  const setEnabled = useSettingStore(state => state.setAlmanacLivePagesA2uiV1)
  if (!supported) return null
  return (
    <Item variant="outline">
      <ItemMedia variant="icon"><FlaskConical /></ItemMedia>
      <ItemContent>
        <ItemTitle>{t('title')}</ItemTitle>
        <ItemDescription className="line-clamp-none">{t('setting')}</ItemDescription>
      </ItemContent>
      <ItemActions className="ml-auto">
        <Switch checked={enabled === true} onCheckedChange={setEnabled} aria-label={t('title')} />
      </ItemActions>
    </Item>
  )
}
