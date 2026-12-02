'use client'

// Fork（almanac ALMNC-110.1）：進階設定的「可自訂區塊（實驗）」開關，跟即時頁面分開（理由見 PR：插槽會改到常駐畫面）。
import { LayoutPanelTop, LayoutTemplate } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Switch } from '@/components/ui/switch'
import { useLivePagesSupported } from '@/lib/live-pages/availability'
import useSettingStore from '@/stores/setting'

export function UiSlotsSetting() {
  const t = useTranslations('uiSlots')
  const supported = useLivePagesSupported()
  const enabled = useSettingStore(state => state.almanacUiSlotsV1)
  const setEnabled = useSettingStore(state => state.setAlmanacUiSlotsV1)
  const domainPage = useSettingStore(state => state.almanacUiSlotsDomainPageV1)
  const setDomainPage = useSettingStore(state => state.setAlmanacUiSlotsDomainPageV1)
  if (!supported) return null

  return (
    <>
      <Item variant="outline">
        <ItemMedia variant="icon"><LayoutTemplate /></ItemMedia>
        <ItemContent>
          <ItemTitle>{t('title')}</ItemTitle>
          <ItemDescription className="line-clamp-none">{t('setting')}</ItemDescription>
        </ItemContent>
        <ItemActions>
          <Switch checked={enabled === true} onCheckedChange={setEnabled} aria-label={t('title')} />
        </ItemActions>
      </Item>
      {/* Fork（almanac ALMNC-110.3）：領域頁整頁試點的子旗標，只在可自訂區塊打開時出現（理由見 PR：整頁會換掉原生畫面的畫法）。 */}
      {enabled === true ? (
        <Item variant="outline">
          <ItemMedia variant="icon"><LayoutPanelTop /></ItemMedia>
          <ItemContent>
            <ItemTitle>{t('domainPage.title')}</ItemTitle>
            <ItemDescription className="line-clamp-none">{t('domainPage.setting')}</ItemDescription>
          </ItemContent>
          <ItemActions>
            <Switch checked={domainPage === true} onCheckedChange={setDomainPage} aria-label={t('domainPage.title')} />
          </ItemActions>
        </Item>
      ) : null}
    </>
  )
}
