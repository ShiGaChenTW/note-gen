// Fork（almanac ALMNC-111.8）：手機 layout 只能透過 startWikiRuntimeUnlessV3 啟動 Wiki 編譯佇列，
// 不可直接呼叫 initWikiRuntime（否則 V3 也會啟動）。layout 太重無法實際渲染，這裡檢查原始碼接線；
// V3 不啟動的行為由 src/lib/wiki/shell-runtime.test.ts 驗證。
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const source = readFileSync(path.join(__dirname, 'layout.tsx'), 'utf8')

describe('mobile layout 的 Wiki 編譯佇列（ALMNC-111.8）', () => {
  it('經由 startWikiRuntimeUnlessV3 啟動，V3 下不呼叫 initWikiRuntime', () => {
    expect(source).toContain("await import('@/lib/wiki/shell-runtime')")
    expect(source).toContain('await startWikiRuntimeUnlessV3()')
    expect(source).not.toMatch(/initWikiRuntime/)
    expect(source).not.toContain("'@/lib/wiki/runtime'")
  })
})
