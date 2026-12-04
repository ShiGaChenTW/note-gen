// Fork（almanac ALMNC-122.11）：工作台提案逐段審核的畫面狀態——每張卡略過了哪幾段（預設全部接受）。
// 只是畫面狀態，不存檔：卡片接受或放棄後就清掉；重新整理後回到全部接受。
import { create } from 'zustand'

interface HunkReviewState {
  /** 卡片 key → 略過的段（0 起算）。 */
  skipped: Record<string, number[]>
  setAccepted: (cardKey: string, index: number, accepted: boolean) => void
  clear: (cardKey: string) => void
}

const useHunkReviewStore = create<HunkReviewState>(set => ({
  skipped: {},
  setAccepted: (cardKey, index, accepted) => set(state => {
    const current = state.skipped[cardKey] ?? []
    const next = accepted ? current.filter(entry => entry !== index) : current.includes(index) ? current : [...current, index].sort((a, b) => a - b)
    return { skipped: { ...state.skipped, [cardKey]: next } }
  }),
  clear: cardKey => set(state => {
    if (!(cardKey in state.skipped)) return state
    const rest = { ...state.skipped }
    delete rest[cardKey]
    return { skipped: rest }
  }),
}))

const NONE: readonly number[] = []

/** 這張卡略過的段（沒有就是空陣列，同一個參照）。 */
export function useSkippedHunks(cardKey: string): readonly number[] {
  return useHunkReviewStore(state => state.skipped[cardKey] ?? NONE)
}

export default useHunkReviewStore
