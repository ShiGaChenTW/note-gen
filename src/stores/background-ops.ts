// Fork（almanac ALMNC-122.9）：背景作業 store（同步、RSS 抓取、夥伴產生提案）。
// 狀態轉換都在 src/lib/background-ops/model.ts（有單元測試）；這裡只包成 zustand，並保管各作業的「重試」做法。
// 各作業的執行點自己回報：同步在 unified-sync-status.tsx、RSS 在 rss-store.ts、夥伴在 workbench/actions.ts 的 kickCommander。
import { create } from 'zustand'
import {
  dismissOp,
  failOp,
  idleOp,
  progressOp,
  requestRetry,
  startOp,
  succeedOp,
  type BackgroundOpKind,
  type BackgroundOpProgress,
  type BackgroundOpsState,
} from '@/lib/background-ops/model'

type RetryHandler = () => Promise<unknown> | unknown

const retryHandlers = new Map<BackgroundOpKind, RetryHandler>()

interface BackgroundOpsStore {
  ops: BackgroundOpsState
  start: (kind: BackgroundOpKind, progress?: BackgroundOpProgress) => void
  progress: (kind: BackgroundOpKind, progress: BackgroundOpProgress) => void
  succeed: (kind: BackgroundOpKind) => void
  fail: (kind: BackgroundOpKind, message: string) => void
  idle: (kind: BackgroundOpKind) => void
  /** 只記下「使用者要求重試」（從別處的重試按鈕進來時用，例如同步面板自己的重試）。 */
  markRetry: (kind: BackgroundOpKind) => void
  /** 使用者按「重試」：記下重試，再交給該作業登記的重試做法；重試本身丟錯就記成新的失敗。 */
  retry: (kind: BackgroundOpKind) => Promise<void>
  /** 使用者按「略過」。 */
  dismiss: (kind: BackgroundOpKind) => void
}

export const useBackgroundOpsStore = create<BackgroundOpsStore>((set, get) => ({
  ops: {},
  start: (kind, progress) => set(state => ({ ops: startOp(state.ops, kind, progress) })),
  progress: (kind, progress) => set(state => ({ ops: progressOp(state.ops, kind, progress) })),
  succeed: kind => set(state => ({ ops: succeedOp(state.ops, kind, Date.now()) })),
  fail: (kind, message) => set(state => ({ ops: failOp(state.ops, kind, message, Date.now()) })),
  idle: kind => set(state => ({ ops: idleOp(state.ops, kind) })),
  markRetry: kind => set(state => ({ ops: requestRetry(state.ops, kind) })),
  retry: async kind => {
    get().markRetry(kind)
    const handler = retryHandlers.get(kind)
    if (!handler) return
    try {
      await handler()
    } catch (error) {
      get().fail(kind, error instanceof Error ? error.message : String(error))
    }
  },
  dismiss: kind => set(state => ({ ops: dismissOp(state.ops, kind) })),
}))

/** 登記某個作業的重試做法（後登記的蓋掉先前的）；回傳取消登記。 */
export function setBackgroundOpRetry(kind: BackgroundOpKind, handler: RetryHandler): () => void {
  retryHandlers.set(kind, handler)
  return () => {
    if (retryHandlers.get(kind) === handler) retryHandlers.delete(kind)
  }
}

/** 追蹤一輪作業：開始時標成進行中，結束時依結果記成功或失敗（failureOf 回傳字串就算失敗）。 */
export async function trackBackgroundOp<T>(
  kind: BackgroundOpKind,
  run: Promise<T>,
  failureOf: (result: T) => string | null = () => null,
): Promise<T> {
  const store = useBackgroundOpsStore.getState()
  store.start(kind)
  try {
    const result = await run
    const failure = failureOf(result)
    if (failure) useBackgroundOpsStore.getState().fail(kind, failure)
    else useBackgroundOpsStore.getState().succeed(kind)
    return result
  } catch (error) {
    useBackgroundOpsStore.getState().fail(kind, error instanceof Error ? error.message : String(error))
    throw error
  }
}
