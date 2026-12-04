// Fork（almanac ALMNC-122.12）：這個 webview 是不是主視窗（label main）。
// 同步、夥伴排程、RSS、筆記庫索引等背景服務只在主視窗跑；獨立的筆記視窗、提案視窗、速記視窗都不跑，
// 否則每開一個視窗就多一份排程，同一件事會做兩次。
// 直接讀 Tauri 注入的 metadata（同步、不用載入 @tauri-apps/api），瀏覽器預覽與測試沒有 Tauri 時視為主視窗（只有這一個）。

export const MAIN_WINDOW_LABEL = 'main'

interface TauriInternalsLike {
  metadata?: { currentWindow?: { label?: unknown }, currentWebview?: { windowLabel?: unknown } }
}

/** 目前 webview 所屬視窗的 label；沒有 Tauri（瀏覽器預覽、測試）時回 null。 */
export function currentWindowLabel(target: unknown = typeof window === 'undefined' ? undefined : window): string | null {
  const internals = (target as { __TAURI_INTERNALS__?: TauriInternalsLike } | undefined)?.__TAURI_INTERNALS__
  const label = internals?.metadata?.currentWindow?.label ?? internals?.metadata?.currentWebview?.windowLabel
  return typeof label === 'string' && label ? label : null
}

/** 主視窗（或沒有 Tauri 的單一視窗環境）才回 true。 */
export function isMainWindow(target: unknown = typeof window === 'undefined' ? undefined : window): boolean {
  const label = currentWindowLabel(target)
  return label === null || label === MAIN_WINDOW_LABEL
}

/** 其他視窗請主視窗叫夥伴跑一輪（payload：{ manual?: boolean }）。主視窗由 ProposalWindowBridge 接。 */
export const MAIN_WINDOW_KICK_COMMANDER = 'main-window:kick-commander'

export async function requestMainWindowKick(options: { manual?: boolean } = {}): Promise<void> {
  try {
    const { emitTo } = await import('@tauri-apps/api/event')
    await emitTo(MAIN_WINDOW_LABEL, MAIN_WINDOW_KICK_COMMANDER, { manual: options.manual === true })
  } catch (error) {
    console.debug('[window-role] main window kick unavailable:', error)
  }
}
