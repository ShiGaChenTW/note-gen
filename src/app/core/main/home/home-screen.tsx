'use client'

// Fork（#31）：首頁。蓋在編輯器與右側欄上方、留著左側欄（不卸載工作區）。
// Fork（ALMNC-16.2、ALMNC-111.9）：首頁／今日入口顯示 v5「今天」主畫面（Classic 的卡片首頁已移除）。
import useHomeStore from '@/stores/home'
import { TodayV3Screen } from '../today-v3/today-v3-screen'

export function HomeScreen() {
  const visible = useHomeStore(state => state.visible)
  const loaded = useHomeStore(state => state.loaded)
  if (!loaded || !visible) return null
  return <TodayV3Screen />
}
