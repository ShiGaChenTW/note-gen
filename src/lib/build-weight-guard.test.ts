// Fork（almanac ALMNC-123）：正式建置的重量守門。
// 原因：Turbopack 正式建置會把每個動態 import 切成獨立的 SSR chunk（74,452 個檔、尖峰 ~15GB、17 分鐘），
// 已改回 webpack（78 秒、6GB）。動態 import 數量是兩種打包器輸出檔數的主要來源，
// 這裡只擋「暴增」：超過門檻代表有人用 import() 大量拆檔，先檢查是否必要再調高門檻。
// 2026-12-04 實測 1392 處；門檻留約 10% 餘裕。
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const MAX_DYNAMIC_IMPORTS = 1550
const SRC = join(__dirname, '..')

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(full)
  }
  return out
}

describe('build weight guard (ALMNC-123)', () => {
  it('keeps dynamic import() count under the budget', () => {
    const pattern = /(^|[^.\w])import\(\s*['"`]/gm
    let count = 0
    for (const file of walk(SRC)) count += readFileSync(file, 'utf8').match(pattern)?.length ?? 0
    expect(count).toBeGreaterThan(0)
    expect(count).toBeLessThanOrEqual(MAX_DYNAMIC_IMPORTS)
  })

  it('builds with webpack, not Turbopack', () => {
    const pkg = JSON.parse(readFileSync(join(SRC, '..', 'package.json'), 'utf8'))
    expect(pkg.scripts.build).toContain('next build')
    expect(pkg.scripts.build).not.toContain('--turbopack')
  })
})
