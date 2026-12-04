// Fork（almanac ALMNC-109）：A2UI 即時頁面對話框開關。命令面板設 open，LivePagesA2uiHost 依此掛對話框。
import { create } from 'zustand'

interface LivePagesA2uiState {
  open: boolean
  setOpen: (open: boolean) => void
}

export const useLivePagesA2uiStore = create<LivePagesA2uiState>(set => ({
  open: false,
  setOpen: open => set({ open }),
}))
