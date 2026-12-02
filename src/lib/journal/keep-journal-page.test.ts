import { afterEach, describe, expect, it } from 'vitest'
import { useUiModeStore } from '@/lib/fork-ui'
import { useMainPageOverlay } from '@/lib/sidebar-v3/main-page-overlay'
import useDailySettingsStore from '@/stores/daily-settings'
import { keepsJournalPage } from './keep-journal-page'

describe('keepsJournalPage', () => {
  afterEach(() => {
    useMainPageOverlay.setState({ visible: false, page: null })
    useDailySettingsStore.setState({ dailyFolder: '20 Journal/21 Daily', dailyPattern: 'YYYYMMDD' })
  })

  it('開著日誌頁時打開日誌筆記：留著日誌頁', () => {
    useUiModeStore.setState({ mode: 'v3', loaded: true })
    useMainPageOverlay.setState({ visible: true, page: 'journal' })
    expect(keepsJournalPage('20 Journal/21 Daily/20261130.md')).toBe(true)
    expect(keepsJournalPage('30 筆記/卡片盒.md')).toBe(false)
    expect(keepsJournalPage('')).toBe(false)
  })

  it('跟著每日筆記設定的資料夾與格式', () => {
    useMainPageOverlay.setState({ visible: true, page: 'journal' })
    useDailySettingsStore.setState({ dailyFolder: 'Daily', dailyPattern: 'YYYY-MM-DD' })
    expect(keepsJournalPage('Daily/2026-11-30.md')).toBe(true)
    expect(keepsJournalPage('20 Journal/21 Daily/20261130.md')).toBe(false)
  })

  it('沒開日誌頁（或開的是別頁）時不攔', () => {
    expect(keepsJournalPage('20 Journal/21 Daily/20261130.md')).toBe(false)
    useMainPageOverlay.setState({ visible: true, page: 'todos' })
    expect(keepsJournalPage('20 Journal/21 Daily/20261130.md')).toBe(false)
  })
})
