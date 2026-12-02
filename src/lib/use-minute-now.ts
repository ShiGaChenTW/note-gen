'use client'

// 從總覽的 use-overview-data 搬出來（almanac ALMNC-119.4），待辦事項頁也用；行為不變。
import { useEffect, useState } from 'react'

/** 分鐘級的「現在」，讓現在線與招呼語每分鐘更新。 */
export function useMinuteNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer: number | undefined
    const align = window.setTimeout(() => {
      setNow(new Date())
      timer = window.setInterval(() => setNow(new Date()), 60_000)
    }, 60_000 - (Date.now() % 60_000))
    return () => {
      window.clearTimeout(align)
      if (timer) window.clearInterval(timer)
    }
  }, [])
  return now
}
