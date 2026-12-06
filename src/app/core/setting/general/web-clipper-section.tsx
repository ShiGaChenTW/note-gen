'use client'

// Fork（almanac ALMNC-111.2）：瀏覽器剪藏（Classic #37）在 V3 的設定入口，放在一般分頁。
// 直接重用記錄分頁的 WebClipperSettings（同一組 get/set_web_clipper_enabled 指令，設定值沿用）；
import { useTranslations } from 'next-intl'
import { SettingSection } from '../components/setting-base'
import { WebClipperSettings } from '../record/web-clipper-settings'

export function WebClipperSection() {
  const t = useTranslations('settings.webClipper')
  return (
    <SettingSection title={t('title')} desc={t('desc')}>
      <WebClipperSettings />
    </SettingSection>
  )
}
