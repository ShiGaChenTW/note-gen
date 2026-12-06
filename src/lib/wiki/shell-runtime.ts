// Fork（almanac ALMNC-111.8）：Classic 介面取消後，V3（桌面與手機）不再啟動 Wiki 編譯佇列，免得在背景耗 token。
// Wiki/ 檔案、wiki 資料表與 wikiSemanticSearchEnabled 設定都保留不動。ALMNC-111.9 移除介面切換時，
// 連同兩個 layout 的呼叫整段刪掉即可。
import { isUiV3 } from '@/lib/fork-ui'

/** 由應用程式外殼（桌面、手機 layout）呼叫；V3 下不啟動，回 undefined。 */
export async function startWikiRuntimeUnlessV3(): Promise<(() => void) | undefined> {
  if (isUiV3()) return undefined
  const { initWikiRuntime } = await import('./runtime')
  return initWikiRuntime()
}
