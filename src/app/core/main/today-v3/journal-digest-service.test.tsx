// Fork（almanac ALMNC-113.2）：今日誌整理的背景觸發——當天日誌存檔後停 2 分鐘沒再改才整理；
// 啟動（第一次看到的修改時間）不觸發；別的筆記存檔不觸發。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import { renderV3 } from '@/test/render-v3'
import { DIGEST_DEBOUNCE_MS } from '@/lib/overview/journal-digest'

vi.mock('@tauri-apps/plugin-store', () => ({
  Store: { load: async () => ({ get: async () => undefined, set: vi.fn(), save: vi.fn() }) },
}))

const { JournalDigestService } = await import('./journal-digest-service')
const { default: useJournalDigestStore } = await import('@/lib/overview/journal-digest-store')
const { default: useVaultIndexStore } = await import('@/stores/vault-index')
const { default: useDailySettingsStore } = await import('@/stores/daily-settings')
const { useSettingsHydrationStore } = await import('@/stores/setting')

const PATH = 'Daily/2026-12-01.md'
const refresh = vi.fn(async () => {})

function setMtime(path: string, mtime: number) {
  const notes = new Map(useVaultIndexStore.getState().notes)
  notes.set(path, { ...(notes.get(path) ?? {}), path, mtime } as never)
  act(() => { useVaultIndexStore.setState({ notes, revision: useVaultIndexStore.getState().revision + 1 }) })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  vi.setSystemTime(new Date(2026, 11, 1, 14, 20))
  refresh.mockClear()
  useJournalDigestStore.setState({ refresh })
  useDailySettingsStore.setState({ dailyFolder: 'Daily', dailyPattern: 'YYYY-MM-DD', initSettings: async () => {} })
  useSettingsHydrationStore.setState({ status: 'ready' })
  useVaultIndexStore.setState({ notes: new Map(), revision: 0 })
})
afterEach(() => { vi.useRealTimers() })

describe('JournalDigestService', () => {
  it('啟動時已經有的日誌只當基準，不整理', () => {
    setMtime(PATH, 1000)
    renderV3(<JournalDigestService />)
    act(() => { vi.advanceTimersByTime(DIGEST_DEBOUNCE_MS * 3) })
    expect(refresh).not.toHaveBeenCalled()
  })

  it('日誌存檔後停 2 分鐘沒再改才整理一次（auto）；中間再存檔重新計時', () => {
    setMtime(PATH, 1000)
    renderV3(<JournalDigestService />)
    setMtime(PATH, 2000)
    act(() => { vi.advanceTimersByTime(DIGEST_DEBOUNCE_MS - 1000) })
    setMtime(PATH, 3000)
    act(() => { vi.advanceTimersByTime(DIGEST_DEBOUNCE_MS - 1000) })
    expect(refresh).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(1000) })
    expect(refresh).toHaveBeenCalledOnce()
    expect(refresh).toHaveBeenCalledWith(expect.objectContaining({ auto: true }))
  })

  it('別的筆記存檔不觸發', () => {
    setMtime(PATH, 1000)
    renderV3(<JournalDigestService />)
    setMtime('Notes/other.md', 1)
    setMtime('Notes/other.md', 2)
    act(() => { vi.advanceTimersByTime(DIGEST_DEBOUNCE_MS * 2) })
    expect(refresh).not.toHaveBeenCalled()
  })

  it('classic 介面不整理', () => {
    setMtime(PATH, 1000)
    renderV3(<JournalDigestService />, { mode: 'classic' })
    setMtime(PATH, 2000)
    act(() => { vi.advanceTimersByTime(DIGEST_DEBOUNCE_MS * 2) })
    expect(refresh).not.toHaveBeenCalled()
  })
})
