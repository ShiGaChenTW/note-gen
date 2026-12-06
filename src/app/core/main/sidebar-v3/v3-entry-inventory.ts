/**
 * Canonical inventory of V3 UI entry points rendered across main navigation,
 * Workbench tabs, Organize tools, domain page actions, quick-add (+) menu, and the anywhere
 * command palette.
 *
 * Kept alongside `v3-entry-inventory.test.tsx` so adding, renaming, or
 * removing an entry in source code fails the suite until the manifest is
 * intentionally updated.
 */
export const V3_ENTRY_INVENTORY = {
  mainNav: ['總覽', '工作台', '行事曆', '日誌', '待辦事項', '知識'],
  companionRow: ['對話', 'Mia · 指揮官', 'Leo · 秘書', 'Nora · 研究員'],
  /** 工作台的分頁；整理是第三個分頁（ALMNC-119.6）。 */
  workbenchTabs: ['審核', '資料源', '整理'],
  /** 工作台整理分頁裡的工具（領域移到主導覽「知識」頁，ALMNC-119.6）。 */
  organizeTabs: ['筆記時間軸', '畫布', '標籤'],
  /** 主導覽「知識」頁的固定入口：頁首的新領域（探索）與左欄的未歸屬（ALMNC-119.5）。 */
  knowledgePage: ['新領域', '未歸屬'],
  /** 領域頁裡的操作按鈕（DomainActions，研究圖需開實驗開關）。 */
  domainActions: ['研究圖'],
  /** ALMNC-111.6：加「新增瀏覽器分頁」（開第一個瀏覽器分頁）。 */
  quickMenu: ['新增資料源', '新增對話', '新增畫布', '新增瀏覽器分頁'],
  experimentalCommandPalette: ['即時頁面（實驗）'],
  /**
   * ALMNC-122.7：有查詢（不是「>」開頭）時命令面板最後一列「交給夥伴」，預設是指揮官，後面接查詢文字。
   * 「待審提案」分組來自工作台的提案，不是固定入口，不列在這裡。
   */
  commandPaletteHandOff: ['交給 Mia · 指揮官 產生提案'],
  /** ALMNC-111.1：有查詢（不是「>」開頭）時命令面板「內文」分組的「在內文中搜尋「查詢」」，選了切到搜尋內文模式。 */
  commandPaletteFulltext: ['在內文中搜尋'],
  /** ALMNC-122.4：指令一律動詞開頭（中文文案規則），「全部筆記」「快捷鍵一覽」「未整理」補上動詞。 */
  commandPalette: [
    // 命令面板評審：空查詢先列最近筆記，再列前三個 V3 主頁（總覽、工作台、行事曆）；其他主頁與指令要搜尋或用「>」
    '前往總覽',
    '前往工作台',
    '前往行事曆',
    '前往日誌',
    '前往待辦事項',
    '前往知識',
    '前往全部筆記',
    '問 AI（隨處對話）',
    '開始新對話',
    '前往資料源',
    '前往未整理',
    // ALMNC-111.1：V3 沒有側欄搜尋框，這個指令改成進入面板的搜尋內文模式
    '搜尋筆記內文',
    '切換左側欄',
    '切換右側欄',
    '切換亮色／深色',
    '開啟設定',
    '新增畫布',
    // ALMNC-122.6：指令清單裡的頁面與建立指令
    '新增筆記',
    '新增資料源',
    '開啟快捷鍵一覽',
    '開啟稍後讀清單',
    '前往整理',
    '拉回右側書背',
    '將作用中窗格推到右側',
    '新增窗格',
    '關閉作用中窗格',
    '切換滑動書背',
    // ALMNC-111.3：classic 首頁任務卡、今日頁「重新掃描」的替代入口
    '查看背景任務',
    '重新掃描筆記庫索引',
    // ALMNC-111.6：開第一個瀏覽器分頁
    '新增瀏覽器分頁',
  ],
} as const
