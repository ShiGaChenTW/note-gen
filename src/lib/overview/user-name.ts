// Fork（almanac ALMNC-113.1）：總覽招呼語接的使用者名稱，存在 store.json 的 userName。
// 目前設定頁還沒有這個欄位（之後補設定 UI 時寫同一個鍵）；沒設定或讀不到（瀏覽器預覽）為空字串，招呼語只寫「早安／午安／晚安」。
export const USER_NAME_KEY = 'userName'

export async function loadOverviewUserName(): Promise<string> {
  try {
    const { Store } = await import('@tauri-apps/plugin-store')
    const store = await Store.load('store.json')
    const value = await store.get<string>(USER_NAME_KEY)
    return typeof value === 'string' ? value.trim() : ''
  } catch {
    return ''
  }
}
