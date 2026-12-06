import { create } from 'zustand'
import type { MainPage } from './nav'

interface MainPageOverlay {
  visible: boolean
  page: MainPage | null
  show: (page: MainPage) => void
  hide: () => void
}

export const useMainPageOverlay = create<MainPageOverlay>(set => ({
  visible: false,
  page: null,
  show: page => set({ visible: true, page }),
  hide: () => set({ visible: false, page: null }),
}))
