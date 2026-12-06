import { create } from 'zustand'

interface WeekOverlay {
  visible: boolean
  show: () => void
  hide: () => void
}

export const useWeekOverlay = create<WeekOverlay>(set => ({
  visible: false,
  show: () => set({ visible: true }),
  hide: () => set({ visible: false }),
}))
