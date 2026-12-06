'use client'

// Fork（almanac ALMNC-111.2）：瀏覽器剪藏（Classic #37）在 V3 的設定入口，放在一般分頁。
// 直接重用記錄分頁的 WebClipperSettings（同一組 get/set_web_clipper_enabled 指令，設定值沿用）；
// 記錄分頁維持 classic-only，classic 下這裡不顯示，避免同一個開關出現兩次。
import { useTranslations } from 'next-intl'
import { useUiV3 } from '@/lib/fork-ui'
import { SettingSection } from '../components/setting-base'
import { WebClipperSettings } from '../record/web-clipper-settings'

export function WebClipperSection() {
  const v3 = useUiV3()
  const t = useTranslations('settings.webClipper')
  if (!v3) return null
  return (
    <SettingSection title={t('title')} desc={t('desc')}>
      <WebClipperSettings />
    </SettingSection>
  )
}
