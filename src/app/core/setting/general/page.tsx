'use client'

import { useTranslations } from 'next-intl'
import { SettingType } from '../components/setting-base'
import { Settings } from 'lucide-react'
import { InterfaceSettings } from './interface-settings'
import { AdvancedSettings } from './advanced-settings'
import { SystemBehaviorSettings } from './system-behavior-settings'
import { UserNameSettings } from './user-name-settings'
import { WebClipperSection } from './web-clipper-section'
import { ReopenSetup } from '@/components/initial-setup/reopen-setup'

export default function GeneralSettingsPage() {
  const t = useTranslations('settings.general')

  return (
    <SettingType
      id="general"
      title={t('title')}
      desc={t('desc')}
      icon={<Settings className="size-4 lg:size-6" />}
    >
      <ReopenSetup />
      {/* Fork（almanac ALMNC-114）：你的名字（總覽招呼語用，只在 V3）。 */}
      <UserNameSettings />
      <SystemBehaviorSettings />
      <InterfaceSettings />
      {/* Fork（almanac ALMNC-111.2）：瀏覽器剪藏的啟用與安裝（只在 V3；classic 在記錄分頁）。 */}
      <WebClipperSection />
      {/* Fork（almanac ALMNC-83.5）：夥伴、Agent 設定區、調研與回顧、自動整理、自動接受搬到夥伴分頁，RSS 搬到電子紙頁。 */}
      <AdvancedSettings />
    </SettingType>
  )
}
