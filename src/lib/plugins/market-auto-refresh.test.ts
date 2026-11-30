// Fork（almanac ALMNC-103）：啟動與定時的市集刷新只為了讓已安裝的市集外掛拿到撤銷清單。
import { describe, expect, it, vi } from 'vitest'
import { autoRefreshPluginMarket } from './market-auto-refresh'

const state = (sources: string[], marketLoading = false) => ({
  installed: sources.map(source => ({ source })),
  marketLoading,
  refreshMarket: vi.fn(async () => {}),
})

describe('autoRefreshPluginMarket', () => {
  it.each([[[]], [['local', 'development']]])('沒裝市集外掛（%j）時不連線', (sources) => {
    const store = state(sources)
    autoRefreshPluginMarket(store)
    expect(store.refreshMarket).not.toHaveBeenCalled()
  })

  it('裝過市集外掛時刷新目錄，但不抓下載統計', () => {
    const store = state(['local', 'marketplace'])
    autoRefreshPluginMarket(store)
    expect(store.refreshMarket).toHaveBeenCalledExactlyOnceWith(true, { statistics: false })
  })

  it('已在載入時不重複刷新', () => {
    const store = state(['marketplace'], true)
    autoRefreshPluginMarket(store)
    expect(store.refreshMarket).not.toHaveBeenCalled()
  })
})
