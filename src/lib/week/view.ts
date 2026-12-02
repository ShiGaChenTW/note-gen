// ALMNC-119.2：行事曆頁停在哪個視圖（月／週／日／事件）。存在 store.json，重開 App 後還在。
import { Store } from '@tauri-apps/plugin-store'
import { create } from 'zustand'
import { isCalendarView, type CalendarView } from './dates'

export const CALENDAR_VIEW_KEY = 'calendarView'
const DEFAULT_VIEW: CalendarView = 'week'

interface CalendarViewState {
  view: CalendarView
  loaded: boolean
  init: () => Promise<void>
  setView: (view: CalendarView) => Promise<void>
}

export const useCalendarViewStore = create<CalendarViewState>((set, get) => ({
  view: DEFAULT_VIEW,
  loaded: false,
  init: async () => {
    if (get().loaded) return
    try {
      const store = await Store.load('store.json')
      const saved = await store.get<unknown>(CALENDAR_VIEW_KEY)
      // 使用者在讀取完成前已經換過視圖就以他選的為準。
      if (isCalendarView(saved) && !get().loaded) set({ view: saved })
    } catch {
      // 讀不到設定就用預設的週視圖
    }
    set({ loaded: true })
  },
  setView: async view => {
    set({ view, loaded: true })
    try {
      const store = await Store.load('store.json')
      await store.set(CALENDAR_VIEW_KEY, view)
      await store.save()
    } catch (error) {
      console.error('[calendar] failed to save view:', error)
    }
  },
}))
