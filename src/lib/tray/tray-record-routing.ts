// Fork（almanac ALMNC-111.7）：系統匣的記錄動作（記文字／截圖／連結／圖片／檔案／待辦／錄音）
// 開「新增資料源」（和標題列＋、側欄↓同一個對話框：unified-record-open 帶 target: 'source'），對應類型預先選好，
// 存進工作台資料源清單。這裡只放與視窗無關、可測的分派。
// Fork（almanac ALMNC-111.9）：Classic 已移除，不再有「打開記錄對話框」的分支。

/** 記錄對話框／新增資料源對話框可預選的類型（emitter 'unified-record-open' 的 type）。 */
export type TrayRecordType = 'recording' | 'scan' | 'text' | 'link' | 'image' | 'file' | 'todo'

/** 系統匣動作 id（含舊別名）對應的記錄類型。新增資料源對話框每種類型都有。 */
export const trayRecordActionTypes: Readonly<Record<string, TrayRecordType>> = {
  'record-audio': 'recording',
  'record-screenshot': 'scan',
  screenshot: 'scan',
  'record-text': 'text',
  text: 'text',
  'record-link': 'link',
  link: 'link',
  'record-image': 'image',
  'record-file': 'file',
  'record-todo': 'todo',
}

export interface TrayRecordOpen {
  event: 'unified-record-open'
  payload: { type: TrayRecordType, target: 'source' }
}

/**
 * 系統匣動作要發的事件；不是記錄動作（新筆記、釘選視窗……）回 null，由呼叫端自己處理。
 * 一律帶 target: 'source' 打開新增資料源。
 */
export function trayRecordOpen(action: string): TrayRecordOpen | null {
  const type = Object.prototype.hasOwnProperty.call(trayRecordActionTypes, action) ? trayRecordActionTypes[action] : undefined
  if (!type) return null
  return { event: 'unified-record-open', payload: { type, target: 'source' } }
}
