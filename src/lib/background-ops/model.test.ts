// Fork（almanac ALMNC-122.9）：背景作業狀態轉換與「失敗停留到處理」。
import { describe, expect, it } from 'vitest'
import {
  dismissOp,
  failOp,
  idleOp,
  listedOps,
  progressOp,
  requestRetry,
  startOp,
  succeedOp,
  summarizeOps,
  type BackgroundOpsState,
} from './model'

describe('背景作業狀態轉換', () => {
  it('開始 → 進度 → 成功：記最後成功時間，清掉進度', () => {
    let state: BackgroundOpsState = {}
    state = startOp(state, 'rss', { done: 0, total: 3 })
    expect(state.rss).toMatchObject({ running: true, progress: { done: 0, total: 3 } })
    state = progressOp(state, 'rss', { done: 2, total: 3 })
    expect(state.rss?.progress).toEqual({ done: 2, total: 3 })
    state = succeedOp(state, 'rss', 1000)
    expect(state.rss).toMatchObject({ running: false, lastSuccessAt: 1000 })
    expect(state.rss?.progress).toBeUndefined()
    expect(state.rss?.failure).toBeUndefined()
  })

  it('沒在跑時更新進度不會變成進行中', () => {
    const state = progressOp({}, 'sync', { done: 1, total: 2 })
    expect(state.sync).toBeUndefined()
  })

  it('失敗：停止進行中並記下訊息與時間', () => {
    let state = startOp({}, 'partner')
    state = failOp(state, 'partner', '模型沒回應', 2000)
    expect(state.partner).toMatchObject({ running: false, failure: { message: '模型沒回應', at: 2000 } })
    expect(summarizeOps(state).failed).toEqual(['partner'])
  })

  it('idleOp 只停掉進行中，不動失敗與成功時間', () => {
    let state = failOp({}, 'sync', '壞了', 1)
    state = startOp(state, 'sync')
    state = idleOp(state, 'sync')
    expect(state.sync).toMatchObject({ running: false, failure: { message: '壞了' } })
  })
})

describe('失敗停留到使用者處理', () => {
  it('之後自動再跑、自動成功都不會清掉失敗', () => {
    let state = failOp({}, 'sync', '網路斷了', 100)
    state = startOp(state, 'sync')
    expect(state.sync?.failure?.message).toBe('網路斷了')
    expect(summarizeOps(state)).toMatchObject({ failed: ['sync'], syncing: true })
    state = succeedOp(state, 'sync', 200)
    expect(state.sync?.failure?.message).toBe('網路斷了')
    expect(state.sync?.lastSuccessAt).toBe(200)
    expect(summarizeOps(state).failed).toEqual(['sync'])
  })

  it('重試成功才清掉失敗', () => {
    let state = failOp({}, 'rss', '抓不到', 100)
    state = requestRetry(state, 'rss')
    expect(state.rss).toMatchObject({ retrying: true, failure: { message: '抓不到' } })
    state = startOp(state, 'rss')
    expect(state.rss?.failure).toBeDefined()
    state = succeedOp(state, 'rss', 300)
    expect(state.rss?.failure).toBeUndefined()
    expect(state.rss?.retrying).toBe(false)
    expect(summarizeOps(state).failed).toEqual([])
  })

  it('重試又失敗：換成新的失敗訊息，仍然停留', () => {
    let state = failOp({}, 'partner', '第一次', 100)
    state = requestRetry(state, 'partner')
    state = failOp(state, 'partner', '第二次', 200)
    expect(state.partner).toMatchObject({ retrying: false, failure: { message: '第二次', at: 200 } })
    // 重試旗標已用掉，之後自動成功也不清
    state = succeedOp(state, 'partner', 300)
    expect(state.partner?.failure?.message).toBe('第二次')
  })

  it('明確略過才清掉失敗', () => {
    let state = failOp({}, 'rss', '抓不到', 100)
    state = dismissOp(state, 'rss')
    expect(state.rss?.failure).toBeUndefined()
    expect(summarizeOps(state).failed).toEqual([])
  })

  it('沒有失敗時按重試或略過不會改狀態', () => {
    const state = succeedOp({}, 'sync', 1)
    expect(requestRetry(state, 'sync')).toBe(state)
    expect(dismissOp(state, 'sync')).toBe(state)
  })
})

describe('摘要與清單', () => {
  it('摘要分出同步中、夥伴進行中、失敗', () => {
    let state = startOp({}, 'sync')
    state = startOp(state, 'partner')
    state = failOp(state, 'rss', 'x', 1)
    expect(summarizeOps(state)).toEqual({ failed: ['rss'], syncing: true, partnerRunning: true, rssRunning: false })
  })

  it('清單依固定順序列出跑過、進行中或失敗的作業', () => {
    let state = failOp({}, 'partner', 'x', 1)
    state = succeedOp(state, 'sync', 2)
    expect(listedOps(state).map(op => op.kind)).toEqual(['sync', 'partner'])
    expect(listedOps(idleOp(startOp({}, 'rss'), 'rss'))).toEqual([])
  })
})
