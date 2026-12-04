// Fork（almanac ALMNC-122.9）：背景作業（同步、RSS 抓取、夥伴產生提案）的狀態模型，純函式。
// 借 Reflect 的 operations store 邏輯：狀態列顯示產品狀態，失敗訊息停留到使用者處理（重試成功或明確略過）。
// 規則：
// - 失敗會「黏住」：之後再跑（start）或自動跑成功（succeed）都不清掉失敗，只更新最後成功時間。
// - 使用者按「重試」（requestRetry）後，下一次成功才清掉失敗；重試又失敗就換成新的失敗訊息。
// - 使用者按「略過」（dismiss）直接清掉失敗。
// zustand 包裝在 src/stores/background-ops.ts。

export type BackgroundOpKind = 'sync' | 'rss' | 'partner'

export const BACKGROUND_OP_KINDS: readonly BackgroundOpKind[] = ['sync', 'rss', 'partner']

export interface BackgroundOpProgress {
  done: number
  total: number
}

export interface BackgroundOpFailure {
  message: string
  at: number
}

export interface BackgroundOp {
  kind: BackgroundOpKind
  /** 這一輪是不是正在跑。 */
  running: boolean
  progress?: BackgroundOpProgress
  /** 最後一次成功完成的時間。 */
  lastSuccessAt?: number
  /** 還沒處理的失敗；有值就算「失敗」，直到重試成功或略過。 */
  failure?: BackgroundOpFailure
  /** 使用者按了重試，等下一輪結果。 */
  retrying: boolean
}

export type BackgroundOpsState = Partial<Record<BackgroundOpKind, BackgroundOp>>

function current(state: BackgroundOpsState, kind: BackgroundOpKind): BackgroundOp {
  return state[kind] ?? { kind, running: false, retrying: false }
}

/** 拿掉進度（這一輪結束或重新開始時）。 */
function withoutProgress(op: BackgroundOp): BackgroundOp {
  const copy = { ...op }
  delete copy.progress
  return copy
}

function put(state: BackgroundOpsState, op: BackgroundOp): BackgroundOpsState {
  return { ...state, [op.kind]: op }
}

/** 開始跑一輪。失敗不清掉（停留到處理）。 */
export function startOp(state: BackgroundOpsState, kind: BackgroundOpKind, progress?: BackgroundOpProgress): BackgroundOpsState {
  const op = withoutProgress(current(state, kind))
  return put(state, { ...op, running: true, ...(progress ? { progress } : {}) })
}

/** 更新進度（沒在跑就不動）。 */
export function progressOp(state: BackgroundOpsState, kind: BackgroundOpKind, progress: BackgroundOpProgress): BackgroundOpsState {
  const op = state[kind]
  if (!op?.running) return state
  return put(state, { ...op, progress })
}

/** 這一輪成功。只有使用者按過重試，成功才清掉失敗。 */
export function succeedOp(state: BackgroundOpsState, kind: BackgroundOpKind, now: number): BackgroundOpsState {
  const op = withoutProgress(current(state, kind))
  const resolved = op.retrying ? { failure: undefined } : {}
  return put(state, { ...op, ...resolved, running: false, retrying: false, lastSuccessAt: now })
}

/** 這一輪失敗：記下（或換成）最新的失敗訊息。 */
export function failOp(state: BackgroundOpsState, kind: BackgroundOpKind, message: string, now: number): BackgroundOpsState {
  const op = withoutProgress(current(state, kind))
  return put(state, { ...op, running: false, retrying: false, failure: { message, at: now } })
}

/** 這一輪結束但沒有結果（例如被略過不跑）：只停掉「進行中」，不動失敗與成功時間。 */
export function idleOp(state: BackgroundOpsState, kind: BackgroundOpKind): BackgroundOpsState {
  const op = state[kind]
  if (!op?.running) return state
  return put(state, { ...withoutProgress(op), running: false })
}

/** 使用者按「重試」：失敗先留著，等下一輪成功才清掉。沒有失敗就不動。 */
export function requestRetry(state: BackgroundOpsState, kind: BackgroundOpKind): BackgroundOpsState {
  const op = state[kind]
  if (!op?.failure) return state
  return put(state, { ...op, retrying: true })
}

/** 使用者按「略過」：清掉失敗。 */
export function dismissOp(state: BackgroundOpsState, kind: BackgroundOpKind): BackgroundOpsState {
  const op = state[kind]
  if (!op?.failure) return state
  return put(state, { ...op, failure: undefined, retrying: false })
}

export function isFailed(op: BackgroundOp | undefined): boolean {
  return Boolean(op?.failure)
}

export interface BackgroundOpsSummary {
  failed: BackgroundOpKind[]
  syncing: boolean
  partnerRunning: boolean
  rssRunning: boolean
}

/** 狀態列用的摘要：失敗的作業、同步中、夥伴進行中、RSS 抓取中。 */
export function summarizeOps(state: BackgroundOpsState): BackgroundOpsSummary {
  return {
    failed: BACKGROUND_OP_KINDS.filter(kind => isFailed(state[kind])),
    syncing: Boolean(state.sync?.running),
    partnerRunning: Boolean(state.partner?.running),
    rssRunning: Boolean(state.rss?.running),
  }
}

/** 清單裡要列的作業：有跑過、正在跑或有失敗的（依固定順序）。 */
export function listedOps(state: BackgroundOpsState): BackgroundOp[] {
  return BACKGROUND_OP_KINDS.flatMap(kind => {
    const op = state[kind]
    return op && (op.running || op.failure || op.lastSuccessAt) ? [op] : []
  })
}
