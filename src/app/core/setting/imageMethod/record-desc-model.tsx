'use client'

// Fork（almanac ALMNC-111.2）：記錄描述模型（markDesc，Classic #38）在 V3 的設定入口，放在影像辨識分頁：
// OCR 辨識後由這個模型產生記錄描述（src/lib/image-recognition.ts → fetchAiDesc）。
// 直接重用記錄分頁的 DefaultModelsSettings，讀寫同一個 store.json 鍵 markDescModel。
import { DefaultModelsSettings } from '../components/default-models-settings'

export function RecordDescModelSection() {
  return <DefaultModelsSettings type="record" />
}
