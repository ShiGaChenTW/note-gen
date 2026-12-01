// Fork（almanac ALMNC-113.2）：今日誌整理的本機快取。只放這台裝置的 localStorage——
// 不寫進日誌筆記或任何筆記，也不進 store.json（store.json 會跟著設定同步到別台）。
// 只留「目前工作區的今天」一份：整理結果（或失敗原因）與今天已送過提案的任務句雜湊。換天或換工作區就當作沒有。
import type { DigestEntry } from './journal-digest'

export const DIGEST_CACHE_KEY = 'almanac.journalDigest.v1'

export interface DigestCacheRecord {
  workspace: string
  date: string
  entry: DigestEntry | null
  /** 今天已送成工作台提案卡的任務句（sentenceKey）。 */
  sent: string[]
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

function storage(): StorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is DigestCacheRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as Partial<DigestCacheRecord>
  return typeof record.workspace === 'string' && typeof record.date === 'string' && Array.isArray(record.sent)
}

/** 讀這個工作區今天的快取；沒有、壞掉、別天或別的工作區都回傳空的一份。 */
export function readDigestCache(workspace: string, date: string, store: StorageLike | null = storage()): DigestCacheRecord {
  const empty: DigestCacheRecord = { workspace, date, entry: null, sent: [] }
  try {
    const raw = store?.getItem(DIGEST_CACHE_KEY)
    if (!raw) return empty
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.workspace !== workspace || parsed.date !== date) return empty
    const entry = parsed.entry && parsed.entry.date === date ? parsed.entry : null
    return { workspace, date, entry, sent: parsed.sent.filter(key => typeof key === 'string') }
  } catch {
    return empty
  }
}

export function writeDigestCache(record: DigestCacheRecord, store: StorageLike | null = storage()): void {
  try {
    store?.setItem(DIGEST_CACHE_KEY, JSON.stringify(record))
  } catch (error) {
    console.warn('[journal-digest] cache not saved', error)
  }
}
