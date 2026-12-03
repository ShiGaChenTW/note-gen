// almanac P0-a：v5 token 數值與 accent 對比度的防回退測試。
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(path.resolve(__dirname, 'fork-theme.css'), 'utf8')
const tokensCss = readFileSync(path.resolve(__dirname, 'fork-tokens.css'), 'utf8')

// ALMNC-7：v5 數值放在新介面開關的區塊內
const V3_SELECTOR = { ':root': ':root:where([data-ui="v3"])', '.dark': '.dark:where([data-ui="v3"])' } as const

function block(selector: ':root' | '.dark'): string {
  const head = `${V3_SELECTOR[selector]} {`
  const start = css.indexOf(`\n${head}`) + 1
  expect(start).toBeGreaterThan(0)
  return css.slice(start, css.indexOf('\n}', start))
}

function token(selector: ':root' | '.dark', name: string): string {
  const match = block(selector).match(new RegExp(`^\\s*--${name}:\\s*([^;]+);`, 'm'))
  if (!match) throw new Error(`missing --${name} in ${selector}`)
  return match[1].trim()
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// ALMNC-33：faint 更新為在 bg、panel 上至少 3.5:1。
// 簡報 §3.1（almanac/2026-11-18_handoff_ornata-style-brief.md）；muted → muted-ink、accent → brand-accent、success → success-ink
const BRIEF = {
  ':root': {
    bg: '#fcfcfd', panel: '#f9f9fa', sunken: '#e9e9e6', statusbar: '#f7f7f8', menu: '#f7f7f8',
    ink: '#191919', 'note-ink': '#191919', 'muted-ink': '#6e6e6a', faint: '#85857f',
    line: '#e3e3e0', 'line-soft': '#ececea',
    hover: 'rgba(25, 25, 25, 0.05)', active: 'rgba(25, 25, 25, 0.09)',
    invert: '#1c1c1c', 'invert-ink': '#fbfbfa',
    danger: '#b3261e', 'success-ink': '#4d8660',
    'brand-accent': '#167a6e', 'brand-accent-ink': '#ffffff',
  },
  // ALMNC-120 S1：V3 深色改成 G2 炭黑（設計規範 v1.1，2026-12-03 Scott 定案）。
  // faint、note-ink、statusbar、line-soft 規範沒有對應或會跌破 ALMNC-33 的 3.5:1，維持原值。
  '.dark': {
    chrome: '#111113', bg: '#1d1d1f', list: '#171719', panel: '#111113', sunken: '#0b0b0c', statusbar: '#1a1c20', menu: '#1d1d1f',
    ink: '#ececee', 'note-ink': '#cbd0d2', 'muted-ink': '#9d9da3', faint: '#7a7a74',
    line: '#2d2d31', 'line-strong': '#48484d', 'line-soft': '#202020',
    hover: '#262629', active: 'rgba(236, 236, 238, 0.1)', sel: '#1e3836',
    invert: '#ececee', 'invert-ink': '#131313',
    danger: '#e5484d', 'success-ink': '#72b588',
    'brand-accent': '#4cc3b0', 'brand-accent-ink': '#0f201d',
  },
} as const

describe('fork-theme v5 tokens', () => {
  for (const selector of [':root', '.dark'] as const) {
    it(`${selector} matches brief §3.1`, () => {
      for (const [name, value] of Object.entries(BRIEF[selector])) {
        expect(token(selector, name), `--${name}`).toBe(value)
      }
    })

    it(`${selector} accent and ink keep >= 4.5:1 on --bg`, () => {
      const bg = token(selector, 'bg')
      expect(contrast(token(selector, 'brand-accent'), bg)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(token(selector, 'ink'), bg)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(token(selector, 'muted-ink'), bg)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(token(selector, 'invert-ink'), token(selector, 'invert'))).toBeGreaterThanOrEqual(4.5)
    })

    it(`${selector} faint keeps >= 3.5:1 on both surfaces and stays softer than muted ink`, () => {
      for (const surface of ['bg', 'panel']) {
        const background = token(selector, surface)
        const faint = contrast(token(selector, 'faint'), background)
        expect(faint, surface).toBeGreaterThanOrEqual(3.5)
        expect(faint, surface).toBeLessThan(contrast(token(selector, 'muted-ink'), background))
      }
    })

    it(`${selector} focus ring stays ink`, () => {
      expect(token(selector, 'ring')).toBe(token(selector, 'foreground'))
    })
  }

  it(':root shadcn primary is the monochrome invert, not a hue', () => {
    // HSL 三元組的飽和度要很低（反白）；V3 淺色待定，維持反白
    const saturation = Number(token(':root', 'primary').split(/\s+/)[1].replace('%', ''))
    expect(saturation).toBeLessThan(10)
  })

  // 2026-12-03 Scott 定案（ALMNC-120）：V3 深色的主要按鈕改用 brand 底、brand-ink 字
  it('.dark shadcn primary is the brand with brand-ink text', () => {
    expect(token('.dark', 'primary')).toBe('170 49.8% 53.1%') // #4cc3b0
    expect(token('.dark', 'primary-foreground')).toBe('169 36.2% 9.2%') // #0f201d
    expect(contrast(token('.dark', 'brand-accent-ink'), token('.dark', 'brand-accent'))).toBeGreaterThanOrEqual(4.5)
    // 選中底上的 ink 字與 brand 圖示都要看得清楚
    expect(contrast(token('.dark', 'ink'), token('.dark', 'sel'))).toBeGreaterThanOrEqual(4.5)
    expect(contrast(token('.dark', 'brand-accent'), token('.dark', 'sel'))).toBeGreaterThanOrEqual(3)
  })

  // R3：淺色待定，新增的面 token 先有暫時值，淺色下不會沒有底色
  it(':root gives the new G2 surface tokens temporary light values', () => {
    expect(token(':root', 'chrome')).toBe('var(--panel)')
    expect(token(':root', 'list')).toBe('var(--bg)')
    expect(token(':root', 'sel')).toBe('var(--active)')
    expect(token(':root', 'line-strong')).toBe('var(--line)')
  })

  it('maps v5 tokens into Tailwind and neutralises named hues', () => {
    for (const name of ['bg', 'panel', 'ink', 'faint', 'line', 'brand', 'chrome', 'list', 'sel', 'line-strong']) {
      expect(tokensCss).toMatch(new RegExp(`--color-${name}:`))
    }
    expect(tokensCss).toMatch(/--color-blue-500: var\(--hue-blue-500\)/)
    const v3Hues = tokensCss.slice(tokensCss.indexOf(':root:where([data-ui="v3"])'))
    expect(v3Hues).toMatch(/--hue-blue-500: oklch\(55\.3% 0\.013 58\.071\)/)
    expect(tokensCss).not.toMatch(/--color-red-/)
    expect(tokensCss).not.toMatch(/--color-green-/)
  })

  it('keeps the global focus ring overridable by Tailwind utilities', () => {
    expect(css).toMatch(/@layer base \{\s*:where\(\[data-ui="v3"\]\) :where\(button, a, input, textarea, select, \[tabindex\]\):focus-visible/)
  })

  it('keeps the classic palette when the new interface is off', () => {
    const classicRoot = css.slice(css.indexOf('\n:root {') + 1, css.indexOf('\n}', css.indexOf('\n:root {')))
    expect(classicRoot).toMatch(/--primary: 31 92% 35%/)
    const classicHues = tokensCss.slice(tokensCss.indexOf('\n:root {'), tokensCss.indexOf(':root:where([data-ui="v3"])'))
    expect(classicHues).toMatch(/--hue-blue-500: oklch\(62\.3% 0\.214 259\.815\)/)
    expect(tokensCss).toMatch(/@custom-variant v3 /)
  })

  it('respects prefers-reduced-motion', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)/)
  })

  // ALMNC-120 S1（設計規範 v1.1）：圓角三級 4／6／12，舊名做成別名；classic 維持 0.5rem。
  // 共用 token 區塊排在淺色區塊之後，同一個選擇器、後寫的生效，所以讀「最後一次定義」。
  it('uses the three-step v3 radius scale with legacy aliases', () => {
    for (const selector of [':root', '.dark'] as const) expect(token(selector, 'radius')).toBe('0.25rem')
    const effective = (name: string) => {
      const values = [...css.matchAll(/\n:root:where\(\[data-ui="v3"\]\) \{([^}]*)\n\}/g)]
        .flatMap(match => [...match[1].matchAll(new RegExp(`^\\s*--${name}:\\s*([^;]+);`, 'gm'))].map(hit => hit[1].trim()))
      return values.at(-1)
    }
    expect(effective('r-sm')).toBe('4px')
    expect(effective('r-ctl')).toBe('6px')
    expect(effective('r-panel')).toBe('12px')
    expect(effective('r-kbd')).toBe('var(--r-sm)')
    expect(effective('r')).toBe('var(--r-ctl)')
    expect(effective('r-row')).toBe('var(--r-ctl)')
    expect(effective('r-md')).toBe('var(--r-panel)')
    expect(['s1', 's2', 's3', 's4', 's5', 's6', 's7'].map(effective)).toEqual(['4px', '8px', '12px', '16px', '24px', '32px', '48px'])
    // 深色區塊不另定圓角，亮暗共用
    expect(block('.dark')).not.toMatch(/--r(?:-[a-z]+)?:/)
    expect(css).toMatch(/:root \{[^}]*--radius: 0\.5rem;/)
  })

  it('maps the six-step v1.1 type scale with fixed line heights', () => {
    const sizes = { numeric: [11, 16], meta: [12, 16], compact: [13, 20], emphasis: [15, 24], title: [20, 28], display: [24, 32] }
    for (const [name, [size, leading]] of Object.entries(sizes)) {
      expect(tokensCss).toContain(`--text-ui-${name}: ${size}px;`)
      expect(tokensCss).toContain(`--text-ui-${name}--line-height: ${leading}px;`)
    }
  })

  // ALMNC-79.1：介面上的引言不再用色條；青綠的引用色條只留給筆記內文（和 Obsidian 一致）
  it('limits the quote bar in the accent allow-list to note content', () => {
    expect(css).not.toContain('caret、引言色條')
    expect(css).toContain('筆記內文的引用色條')
  })
})
