// Fork（almanac ALMNC-111.6）：V3 開第一個瀏覽器分頁的入口（⌘K、側欄「＋」選單）。
// 跟書背指令一樣走 emitter：editor-layout 接到後在作用中群組呼叫 handleNewBrowser；
// 同時叫 home-service 收起蓋在編輯區上的全頁畫面（今天、工作台、整理⋯⋯）。
import emitter from '@/lib/emitter'

/** 送出「開瀏覽器分頁」請求；編輯區還沒掛上（沒有人接）時回傳 false，呼叫端自己提示。 */
export function requestNewBrowserTab(): boolean {
  if (!emitter.all.get('editor-new-browser-tab')?.length) return false
  emitter.emit('show-editor')
  emitter.emit('editor-new-browser-tab')
  return true
}
