// Fork（almanac ALMNC-62、ALMNC-122.3）：V3 左側欄的寬度範圍。
// page.tsx 是 Next 的頁面檔，不能有額外的具名匯出，所以常數與計算放在這裡（也方便單元測試）。

export const V3_LEFT_MIN_PX = 200
export const V3_LEFT_MAX_PX = 400

// 拖曳或鍵盤調寬側欄時，右欄（側欄右邊的整塊主內容）至少留 480px。
// 480px 約是審核卡片一行 30 個中文字加左右內距，再窄就得斷成很短的行；預設視窗 1360px、側欄最寬 400px 時碰不到，
// 只在版面窄於 880px 時才把側欄上限往下壓（最低不低於 V3_LEFT_MIN_PX）。
export const V3_MAIN_MIN_PX = 480

/**
 * 依版面寬度算出 V3 側欄實際可拉到的最寬值：保留右欄最小寬度，結果夾在 200–400px。
 * othersMinPx 是中、右面板依百分比 minSize 換算的最小總寬；比 V3_MAIN_MIN_PX 大時以它為準（函式庫不會讓側欄擠掉它們）。
 */
export function v3LeftMaxPx(groupWidth: number, othersMinPx = 0): number {
  if (!Number.isFinite(groupWidth) || groupWidth <= 0) return V3_LEFT_MAX_PX
  const reserved = Math.max(V3_MAIN_MIN_PX, Number.isFinite(othersMinPx) ? othersMinPx : 0)
  return Math.round(Math.min(V3_LEFT_MAX_PX, Math.max(V3_LEFT_MIN_PX, groupWidth - reserved)))
}
