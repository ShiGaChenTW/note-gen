'use client'

// Fork（almanac ALMNC-111.4）：今天頁（classic）與日誌頁焦點面板（V3）共用的讀取 hook。
// 原本在 classic 專用的 today/use-today-data.ts，搬到這裡讓 V3 用；classic 改 import 這裡，行為不變。
import { useEffect, useState } from 'react'
import { parseDailyNote, type DailyNote } from '@/lib/daily/daily-note'
import { readNote } from '@/lib/daily/note-io'
import { countCarryable } from '@/lib/today/today-actions'

/** 分鐘級的「現在」，讓進程與「現在」線每分鐘前進。 */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const tick = () => setNow(new Date())
    const align = window.setTimeout(() => {
      tick()
      timer = window.setInterval(tick, 60_000)
    }, 60_000 - (Date.now() % 60_000))
    let timer: number | undefined
    return () => {
      window.clearTimeout(align)
      if (timer) window.clearInterval(timer)
    }
  }, [])
  return now
}

/** 今日筆記的解析結果；檔案變動（mtime）時重讀。 */
export function useDailyNote(path: string, mtime: number): DailyNote | null {
  const [dailyNote, setDailyNote] = useState<DailyNote | null>(null)
  useEffect(() => {
    let cancelled = false
    void readNote(path).then(content => {
      if (!cancelled) setDailyNote(content === null ? null : parseDailyNote(content))
    }).catch(() => { if (!cancelled) setDailyNote(null) })
    return () => { cancelled = true }
  }, [path, mtime])
  return dailyNote
}

/** 昨天日記裡可帶入今天的未完成任務數（D6）。 */
export function useCarryable(now: Date, revision: number): number {
  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`
  const [carryable, setCarryable] = useState(0)
  useEffect(() => {
    let cancelled = false
    void countCarryable(now).then(count => { if (!cancelled) setCarryable(count) }).catch(() => undefined)
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey, revision])
  return carryable
}
