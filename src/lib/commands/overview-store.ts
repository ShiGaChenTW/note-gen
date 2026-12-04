// Fork（almanac ALMNC-122.6）：⌘/ 快捷鍵一覽的開關。
import { create } from 'zustand'

interface ShortcutsOverviewState {
  open: boolean
  setOpen: (open: boolean) => void
  toggle: () => void
}

export const useShortcutsOverview = create<ShortcutsOverviewState>(set => ({
  open: false,
  setOpen: open => set({ open }),
  toggle: () => set(state => ({ open: !state.open })),
}))
