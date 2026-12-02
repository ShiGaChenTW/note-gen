import { create } from 'zustand'
import { isUiV3 } from '@/lib/fork-ui'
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
  show: page => { if (isUiV3()) set({ visible: true, page }) },
  hide: () => set({ visible: false, page: null }),
}))
