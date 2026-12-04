// Fork（almanac ALMNC-122.9）：背景作業 store——重試交給登記的做法、重試成功才清失敗、追蹤一輪的結果。
import { beforeEach, describe, expect, it } from 'vitest'
import { setBackgroundOpRetry, trackBackgroundOp, useBackgroundOpsStore } from './background-ops'

beforeEach(() => {
  useBackgroundOpsStore.setState({ ops: {} })
})

describe('背景作業 store', () => {
  it('trackBackgroundOp：成功記最後成功時間；failureOf 回傳訊息就記成失敗', async () => {
    await trackBackgroundOp('partner', Promise.resolve({ failed: 0 }))
    expect(useBackgroundOpsStore.getState().ops.partner).toMatchObject({ running: false })
    expect(useBackgroundOpsStore.getState().ops.partner?.lastSuccessAt).toBeTypeOf('number')
    await trackBackgroundOp('partner', Promise.resolve({ failed: 2 }), result => result.failed ? '兩則分析失敗' : null)
    expect(useBackgroundOpsStore.getState().ops.partner?.failure?.message).toBe('兩則分析失敗')
  })

  it('trackBackgroundOp：丟錯記成失敗並往外丟', async () => {
    await expect(trackBackgroundOp('sync', Promise.reject(new Error('斷線')))).rejects.toThrow('斷線')
    expect(useBackgroundOpsStore.getState().ops.sync?.failure?.message).toBe('斷線')
  })

  it('重試：呼叫登記的做法，這輪成功後清掉失敗', async () => {
    useBackgroundOpsStore.getState().fail('rss', '抓不到')
    let called = 0
    const off = setBackgroundOpRetry('rss', async () => {
      called++
      await trackBackgroundOp('rss', Promise.resolve(null))
    })
    await useBackgroundOpsStore.getState().retry('rss')
    expect(called).toBe(1)
    expect(useBackgroundOpsStore.getState().ops.rss?.failure).toBeUndefined()
    off()
  })

  it('重試的做法丟錯：記成新的失敗', async () => {
    useBackgroundOpsStore.getState().fail('sync', '第一次')
    const off = setBackgroundOpRetry('sync', () => { throw new Error('還是不行') })
    await useBackgroundOpsStore.getState().retry('sync')
    expect(useBackgroundOpsStore.getState().ops.sync?.failure?.message).toBe('還是不行')
    off()
  })

  it('沒按重試時，自動成功不清失敗；略過才清', async () => {
    useBackgroundOpsStore.getState().fail('sync', '壞了')
    await trackBackgroundOp('sync', Promise.resolve(null))
    expect(useBackgroundOpsStore.getState().ops.sync?.failure?.message).toBe('壞了')
    useBackgroundOpsStore.getState().dismiss('sync')
    expect(useBackgroundOpsStore.getState().ops.sync?.failure).toBeUndefined()
  })
})
