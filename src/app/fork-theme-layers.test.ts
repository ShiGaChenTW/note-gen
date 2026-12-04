// Fork（almanac ALMNC-122.10）：設計 token 分成原始層（--raw-*）與語意層之後，畫面不能變。
// 這支測試照 CSS 的串接順序，算出四種情況（classic／V3 × 亮／暗）下每個 token 的最終值（var() 全部展開），
// 和 fixture（拆層前 origin/dev 版 fork-theme.css 算出的值）逐一比對。新增的 --raw-* 不在 fixture 裡，不比對。
// 刻意改色值時：確認是要改的，再用 UPDATE_FORK_THEME_FIXTURE=1 重跑這支測試更新 fixture，並在 PR 說明。
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(__dirname, '..')
const THEME_CSS = ['app/fork-theme.css']
const FIXTURE = join(__dirname, '__fixtures__/fork-theme-resolved.json')

const ROOT = ':root'
const DARK = '.dark'
const V3_ROOT = ':root:where([data-ui="v3"])'
const V3_DARK = '.dark:where([data-ui="v3"])'

/** 四種情況各自會套到 <html> 的選擇器。這四種特異度相同，最終值由檔案裡的先後順序決定。 */
const THEMES: Record<string, string[]> = {
  'classic-light': [ROOT],
  'classic-dark': [ROOT, DARK],
  'v3-light': [ROOT, V3_ROOT],
  'v3-dark': [ROOT, V3_ROOT, DARK, V3_DARK],
}

interface Decl { selector: string, name: string, value: string }

/** 讀出最外層規則（選擇器 → 自訂屬性），依檔案順序排列；@font-face、@layer、@media 裡的不算。 */
function parseDecls(file: string): Decl[] {
  const text = readFileSync(join(SRC, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const decls: Decl[] = []
  const stack: string[] = []
  let start = 0
  const statement = (end: number) => {
    const match = /^\s*(--[\w-]+)\s*:([\s\S]*)$/.exec(text.slice(start, end))
    if (match && stack.length === 1) decls.push({ selector: stack[0], name: match[1], value: match[2].trim() })
  }
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === ';') {
      statement(i)
      start = i + 1
    } else if (char === '{') {
      stack.push(text.slice(start, i).trim().replace(/\s+/g, ' '))
      start = i + 1
    } else if (char === '}') {
      statement(i)
      stack.pop()
      start = i + 1
    }
  }
  return decls
}

/** 依串接順序取得某個情況下的宣告值，再把 var() 展開成最終值（未定義且沒有預設值的 var() 原樣保留）。 */
function resolveTheme(decls: Decl[], selectors: string[]): Record<string, string> {
  const declared = new Map<string, string>()
  for (const decl of decls) {
    if (selectors.includes(decl.selector)) declared.set(decl.name, decl.value)
  }
  const resolve = (name: string, seen: Set<string>): string | undefined => {
    const value = declared.get(name)
    if (value === undefined || seen.has(name)) return undefined
    const next = new Set(seen).add(name)
    let out = value
    for (let guard = 0; guard < 50 && /var\(/.test(out); guard++) {
      const replaced = out.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g, (whole, ref: string, fallback?: string) =>
        resolve(ref, next) ?? fallback?.trim() ?? whole.replace('var(', 'unresolved('))
      if (replaced === out) break
      out = replaced
    }
    return out.replace(/unresolved\(/g, 'var(').replace(/\s+/g, ' ').trim()
  }
  const result: Record<string, string> = {}
  for (const name of [...declared.keys()].sort()) result[name] = resolve(name, new Set()) ?? ''
  return result
}

const DECLS = THEME_CSS.flatMap(parseDecls)
const CURRENT = Object.fromEntries(Object.entries(THEMES).map(([theme, selectors]) => [theme, resolveTheme(DECLS, selectors)]))

if (process.env.UPDATE_FORK_THEME_FIXTURE) {
  writeFileSync(FIXTURE, `${JSON.stringify(CURRENT, null, 2)}\n`)
}

const BEFORE = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Record<string, Record<string, string>>

describe('fork-theme token layers keep every final value (ALMNC-122.10)', () => {
  it('the fixture covers the semantic tokens of all four themes', () => {
    expect(Object.keys(BEFORE).sort()).toEqual(Object.keys(THEMES).sort())
    for (const name of ['--bg', '--panel', '--ink', '--muted-ink', '--line', '--line-strong', '--chrome', '--sel', '--danger', '--brand-accent']) {
      expect(BEFORE['v3-light'][name], name).toBeTruthy()
      expect(BEFORE['v3-dark'][name], name).toBeTruthy()
    }
  })

  for (const theme of Object.keys(THEMES)) {
    it(`${theme}: every token resolves to the same final value as before the split`, () => {
      const changed = Object.entries(BEFORE[theme])
        .filter(([name, value]) => CURRENT[theme][name] !== value)
        .map(([name, value]) => `${name}: ${value} → ${CURRENT[theme][name] ?? '(missing)'}`)
      expect(changed).toEqual([])
    })
  }

  it('the resolver expands chained aliases (v3-dark --statusbar → --chrome → raw)', () => {
    expect(CURRENT['v3-dark']['--statusbar']).toBe('#111113')
    expect(CURRENT['v3-light']['--caret']).toBe('#167a6e')
  })
})
