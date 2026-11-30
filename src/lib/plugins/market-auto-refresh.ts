// Fork（almanac ALMNC-103）：外掛市集放在上游下載站。啟動與定時刷新只為了讓已安裝的市集外掛拿到撤銷清單，
// 沒裝過市集外掛就不連線，也不抓下載統計；開市集頁時照舊完整載入。
interface PluginMarketState {
  installed: ReadonlyArray<{ source: string }>
  marketLoading: boolean
  refreshMarket: (force?: boolean, options?: { statistics?: boolean }) => Promise<void>
}

export function autoRefreshPluginMarket(state: PluginMarketState): void {
  if (state.marketLoading || !state.installed.some(plugin => plugin.source === 'marketplace')) return
  void state.refreshMarket(true, { statistics: false })
}
