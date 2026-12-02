// Fork（almanac ALMNC-116）：接受秘書時段失敗時的提示。工作台與總覽（useDecideActions）共用，兩個入口說法一致。
//   行事曆沒開放存取 → 說清楚是權限問題，附「開啟行事曆權限」：還沒問過就跳系統詢問，問過被拒就打開系統設定。
//   其他 → 維持「此時段已無法使用，或原任務已變更。」
import { openUrl } from '@tauri-apps/plugin-opener'
import { requestCalendarAccess } from '@/lib/calendar/calendar'
import { CalendarAccessRequired, SlotUnavailable } from './apply'

export const CALENDAR_PRIVACY_URL = 'x-apple.systempreferences:com.apple.preference.security?Privacy_Calendars'

export interface SlotErrorToast {
  message: string
  action?: { label: string, onClick: () => void }
}

/** 先問系統；仍未授權（已被拒、受限）就打開系統設定的行事曆隱私頁。 */
export async function grantCalendarAccess(deps: { request?: typeof requestCalendarAccess, open?: (url: string) => Promise<void> } = {}): Promise<boolean> {
  const request = deps.request ?? requestCalendarAccess
  const open = deps.open ?? openUrl
  const response = await request(new Date()).catch(() => null)
  if (response?.access === 'granted') return true
  await open(CALENDAR_PRIVACY_URL).catch(error => console.warn('[timeslots] open calendar settings failed:', error))
  return false
}

/** 時段相關錯誤對應的提示；不是時段錯誤回 null，交給呼叫端原本的處理。 */
export function slotErrorToast(error: unknown, t: (key: 'slotUnavailable' | 'calendarAccessRequired' | 'openCalendarAccess') => string, grant: () => void = () => void grantCalendarAccess()): SlotErrorToast | null {
  if (error instanceof CalendarAccessRequired) {
    return { message: t('calendarAccessRequired'), action: { label: t('openCalendarAccess'), onClick: grant } }
  }
  if (error instanceof SlotUnavailable) return { message: t('slotUnavailable') }
  return null
}
