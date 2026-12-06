// Fork（almanac ALMNC-111.1）：V3 沒有側欄搜尋框，「聚焦側欄搜尋」的請求（外掛的 app.openSearch、⌘F、
// 其他呼叫 requestSidebarSearchFocus 的地方）改成打開指令面板的「搜尋內文」。
// 由 V3 才掛的 AnywhereService 訂閱；classic 不訂閱，行為不變。
import { useSidebarStore } from '@/stores/sidebar'
import { useAnywhereStore } from './store'

/** 開始把側欄搜尋請求轉給指令面板；回傳取消訂閱。只對訂閱之後的新請求反應。 */
export function bridgeSidebarSearchToPalette(): () => void {
  return useSidebarStore.subscribe((state, previous) => {
    if (state.sidebarSearchFocusRequest !== previous.sidebarSearchFocusRequest && state.sidebarSearchFocusRequest > 0) {
      useAnywhereStore.getState().openFulltextSearch()
    }
  })
}
