// Fork（almanac ALMNC-113.1／ALMNC-114）：總覽招呼語接的使用者名稱，存在 store.json 的 userName。
// 設定「你的名字」（src/app/core/setting/general/user-name-settings.tsx）寫入；總覽讀同一個 store，改了立刻反映。
// 和「本名」不同：本名是使用者替夥伴角色取的名字，這裡是使用者自己的稱呼。
// 沒設定或讀不到（瀏覽器預覽）為空字串，招呼語只寫「早安／午安／晚安」。
import { create } from 'zustand'
import { notifyStoreKeyWritten } from '@/lib/almanac-sync/notify'

export const USER_NAME_KEY = 'userName'
/** 輸入上限；招呼語另外用 CSS 截斷，不換行。 */
export const USER_NAME_MAX_LENGTH = 40

/** 前後空白去掉、中間連續空白縮成一個，超過上限截掉。 */
export function normalizeUserName(value: unknown): string {
  if (typeof value !== 'string') return ''
  return Array.from(value.trim().replace(/\s+/g, ' ')).slice(0, USER_NAME_MAX_LENGTH).join('').trim()
}

async function openStore() {
  const { Store } = await import('@tauri-apps/plugin-store')
  return Store.load('store.json')
}

export const useUserNameStore = create<{
  name: string
  ready: boolean
  load: () => Promise<void>
  /** 寫入 store.json；空字串＝清掉（刪除這個鍵）。回傳實際存下的名字。 */
  setName: (value: string) => Promise<string>
}>((set, get) => ({
  name: '',
  ready: false,
  load: async () => {
    if (get().ready) return
    try {
      const store = await openStore()
      const name = normalizeUserName(await store.get<string>(USER_NAME_KEY))
      if (!get().ready) set({ name, ready: true })
    } catch {
      if (!get().ready) set({ name: '', ready: true })
    }
  },
  setName: async value => {
    const name = normalizeUserName(value)
    const store = await openStore()
    if (name) await store.set(USER_NAME_KEY, name)
    else await store.delete(USER_NAME_KEY)
    await store.save()
    // 帳號層級設定：寫入後排設定同步（直接 store.set 不會觸發上傳）
    notifyStoreKeyWritten(USER_NAME_KEY)
    set({ name, ready: true })
    return name
  },
}))
