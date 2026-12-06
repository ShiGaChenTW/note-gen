// Fork（almanac ALMNC-9）：⌘K／⌘⇧P 命令面板與隨處對話面板的開關狀態。
import { create } from 'zustand'

/** Fork（almanac ALMNC-111.1）：面板的模式。fulltext 是「搜尋內文」，清單改列筆記內文的命中段落。 */
export type PaletteMode = 'default' | 'fulltext'

interface AnywhereState {
  paletteOpen: boolean
  chatOpen: boolean
  /** Fork（almanac ALMNC-54.18）：V3 的 AnywhereService 掛著時為 true；這時 ⌘⇧P 交給它，上游的外掛命令面板不接。 */
  paletteHosted: boolean
  /** Fork（almanac ALMNC-111.1）：目前的面板模式；一般打開一律回到 default。 */
  paletteMode: PaletteMode
  /** Fork（almanac ALMNC-111.1）：openFulltextSearch 帶進輸入框的字串。 */
  paletteSeed: string
  /** Fork（almanac ALMNC-111.1）：每次 openFulltextSearch 加 1，面板看到變化就把 paletteSeed 填進輸入框（面板已開著也一樣）。 */
  paletteSeedRequest: number
  setPaletteOpen: (open: boolean) => void
  togglePalette: () => void
  setChatOpen: (open: boolean) => void
  toggleChat: () => void
  setPaletteMode: (mode: PaletteMode) => void
  /** Fork（almanac ALMNC-111.1）：打開面板並切到「搜尋內文」，輸入框帶入 query（沒給就空白）。 */
  openFulltextSearch: (query?: string) => void
}

export const useAnywhereStore = create<AnywhereState>((set) => ({
  paletteOpen: false,
  chatOpen: false,
  paletteHosted: false,
  paletteMode: 'default',
  paletteSeed: '',
  paletteSeedRequest: 0,
  // 兩個面板不同時開：開一個就收另一個
  setPaletteOpen: (paletteOpen) => set(paletteOpen ? { paletteOpen, chatOpen: false, paletteMode: 'default', paletteSeed: '' } : { paletteOpen }),
  togglePalette: () => set(state => (state.paletteOpen ? { paletteOpen: false } : { paletteOpen: true, chatOpen: false, paletteMode: 'default', paletteSeed: '' })),
  setChatOpen: (chatOpen) => set(chatOpen ? { chatOpen, paletteOpen: false } : { chatOpen }),
  toggleChat: () => set(state => (state.chatOpen ? { chatOpen: false } : { chatOpen: true, paletteOpen: false })),
  setPaletteMode: (paletteMode) => set({ paletteMode }),
  openFulltextSearch: (query = '') => set(state => ({
    paletteOpen: true,
    chatOpen: false,
    paletteMode: 'fulltext',
    paletteSeed: query,
    paletteSeedRequest: state.paletteSeedRequest + 1,
  })),
}))
