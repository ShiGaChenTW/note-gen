// Fork（almanac ALMNC-111.8）：V3 下應用程式外殼不啟動 Wiki 編譯佇列；Classic 照舊啟動。
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useUiModeStore } from '@/lib/fork-ui'

const runtime = vi.hoisted(() => {
  const cleanup = () => {}
  return { cleanup, initWikiRuntime: vi.fn(async () => cleanup) }
})
vi.mock('./runtime', () => ({ initWikiRuntime: runtime.initWikiRuntime }))

const { startWikiRuntimeUnlessV3 } = await import('./shell-runtime')

afterEach(() => {
  runtime.initWikiRuntime.mockClear()
})

describe('startWikiRuntimeUnlessV3', () => {
  it('V3 不呼叫 initWikiRuntime，回 undefined', async () => {
    useUiModeStore.setState({ mode: 'v3' })
    expect(await startWikiRuntimeUnlessV3()).toBeUndefined()
    expect(runtime.initWikiRuntime).not.toHaveBeenCalled()
  })

  it('Classic 照舊啟動並交回清理函式', async () => {
    useUiModeStore.setState({ mode: 'classic' })
    expect(await startWikiRuntimeUnlessV3()).toBe(runtime.cleanup)
    expect(runtime.initWikiRuntime).toHaveBeenCalledTimes(1)
  })
})
