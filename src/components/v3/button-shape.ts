// Fork（almanac ALMNC-56.6，RPT-2026-009 V06）：V3 按鈕統一的高度與圓角。
// 對話、收集、工作台的主要按鈕原本有 28、30、32 px 三種高度；一律用這組。
// ALMNC-120 S1（設計規範 v1.1）：高 28 px、圓角 --r-ctl（6 px）。主要按鈕的 brand 底在 fork-theme.css 的 V3 深色 --primary。
export const V3_BUTTON_SHAPE = 'h-7 rounded-(--r-ctl)'

/**
 * 按鈕裡的鍵盤提示（共用的 components/ui/kbd.tsx）：底色與字色跟著按鈕走，
 * 主要按鈕（反白）上也看得清楚。
 */
export const KBD_ON_BUTTON = 'text-current v3:bg-current/15'
