'use client'

// Fork（almanac ALMNC-7）：新舊介面開關的同步元件。
// Fork（almanac ALMNC-111.9）：Classic 已移除——設定列與跨視窗 storage 同步拿掉，只剩啟動檢查與一次性的提示。
import { useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { useUiModeStore } from '@/lib/fork-ui'

/** 掛在 root layout：啟動時套 v3，並檢查舊使用者是否存過 classic */
export function UiModeSync() {
  useEffect(() => {
    void useUiModeStore.getState().load().catch(error => {
      console.warn('[ui-mode] load failed, keeping v3:', error)
    })
  }, [])
  return null
}

const RETIRED_CLASSIC_TOAST_ID = 'almanac-classic-retired'

/** 掛在語系 provider 內：存過 classic 的使用者第一次啟動時提示一次，顯示後把存的值改成 v3 */
export function RetiredClassicNotice() {
  const t = useTranslations('settings.general.interface.uiMode')
  const notice = useUiModeStore(state => state.retiredClassicNotice)

  useEffect(() => {
    if (!notice) return
    // 固定 id：開發模式 effect 跑兩次也只會有一則
    toast.info(t('classicRetired'), { id: RETIRED_CLASSIC_TOAST_ID })
    void useUiModeStore.getState().acknowledgeRetiredClassic().catch(error => {
      console.warn('[ui-mode] failed to rewrite retired classic mode:', error)
    })
  }, [notice, t])

  return null
}
