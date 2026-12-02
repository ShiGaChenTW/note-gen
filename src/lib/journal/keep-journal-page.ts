// Fork（almanac ALMNC-119.3）：日誌頁是編輯器旁的一欄。開著日誌頁時打開的是日誌筆記（日誌頁裡點的，或剛點完導覽就從檔案樹點的），
// 日誌頁留著、選取跟著換；打開其他筆記才照舊收起（home-service 的「從左側欄開檔收起全頁畫面」）。
import { parseDailyNotePath } from '@/lib/daily/format'
import { useMainPageOverlay } from '@/lib/sidebar-v3/main-page-overlay'
import useDailySettingsStore from '@/stores/daily-settings'

export function keepsJournalPage(path: string | null | undefined): boolean {
  if (!path || useMainPageOverlay.getState().page !== 'journal') return false
  const { dailyFolder, dailyPattern } = useDailySettingsStore.getState()
  return parseDailyNotePath(path, dailyFolder, dailyPattern) !== null
}
