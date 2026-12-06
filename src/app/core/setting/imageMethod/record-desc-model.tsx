'use client'

// Fork（almanac ALMNC-111.2）：記錄描述模型（markDesc，Classic #38）在 V3 的設定入口，放在影像辨識分頁：
// OCR 辨識後由這個模型產生記錄描述（src/lib/image-recognition.ts → fetchAiDesc）。
// 直接重用記錄分頁的 DefaultModelsSettings，讀寫同一個 store.json 鍵 markDescModel；classic 下記錄分頁已有，這裡不顯示。
import { useUiV3 } from '@/lib/fork-ui'
import { DefaultModelsSettings } from '../components/default-models-settings'

export function RecordDescModelSection() {
  const v3 = useUiV3()
  return v3 ? <DefaultModelsSettings type="record" /> : null
}
