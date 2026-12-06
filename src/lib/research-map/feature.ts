// 研究圖能不能用（ALMNC-96.3）。純函式；讀 store 與平台的版本在 availability.ts。

export interface ResearchMapEnvironment {
  isTauri: boolean
  isMobile: boolean
  /** 設定值可能來自舊版或手改的 store.json，所以收 unknown。 */
  flag: unknown
}

/** 第一版只給桌面 Tauri＋實驗旗標明確開啟。 */
export function isResearchMapAvailable({ isTauri, isMobile, flag }: ResearchMapEnvironment): boolean {
  return isTauri && !isMobile && flag === true
}
