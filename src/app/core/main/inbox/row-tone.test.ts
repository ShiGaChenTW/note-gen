// almanac ALMNC-56.5（RPT-2026-009 V04）：Inbox 選中列用 bg-active、滑過用 bg-hover，選中一定比滑過深；classic 不變。
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PLAIN_ROW, recordRowTone, ROW } from './row-tone'

const classes = (value: string) => value.split(/\s+/).filter(Boolean)

describe('recordRowTone', () => {
  it('V3: hovering an unselected row uses bg-hover', () => {
    expect(classes(recordRowTone(false, false))).toContain('v3:hover:bg-hover')
    expect(classes(PLAIN_ROW)).toContain('v3:hover:bg-hover')
  })

  it('V3: a selected row uses bg-active and keeps it on hover (never the lighter hover tone)', () => {
    const tone = classes(recordRowTone(true, false))
    expect(tone).toEqual(expect.arrayContaining(['v3:bg-active', 'v3:hover:bg-active']))
    expect(tone).not.toContain('v3:hover:bg-hover')
  })

  it('classic keeps its original accent tones', () => {
    expect(ROW).toBe('transition-colors duration-100 hover:bg-accent/70')
    const strip = (value: string) => classes(value).filter(name => !name.startsWith('v3:'))
    expect(strip(recordRowTone(false, false))).toEqual(classes(ROW))
    expect(strip(recordRowTone(true, false))).toEqual([...classes(ROW), 'bg-accent/40'])
    expect(strip(recordRowTone(false, true))).toEqual([...classes(ROW), 'bg-hover', 'hover:bg-active'])
  })

  // ALMNC-120 S1：G2 深色的 --hover 改成實色（#262629），改成「疊在 --bg 上之後」比較離 --bg 有多遠
  it('the V3 active tone is darker than the hover tone in both light and dark', () => {
    const theme = readFileSync(new URL('../../../fork-theme.css', import.meta.url), 'utf8')
    const rgb = (value: string): [number, number, number, number] => {
      const hex = /^#([0-9a-f]{6})$/i.exec(value)
      if (hex) return [0, 2, 4].map(i => parseInt(hex[1].slice(i, i + 2), 16)).concat(1) as [number, number, number, number]
      const [r, g, b, a] = /rgba\(([^)]*)\)/.exec(value)![1].split(',').map(Number)
      return [r, g, b, a]
    }
    // Fork（almanac ALMNC-122.10）：色值拆成原始層 --raw-* 與語意層；找定義 --bg 的語意區塊，再把 var(--raw-*) 換成原始色值
    for (const block of [':root:where([data-ui="v3"]) {', '.dark:where([data-ui="v3"]) {']) {
      const body = theme.split(block).slice(1).map(rest => rest.slice(0, rest.indexOf('}'))).find(text => /--bg:/.test(text))!
      const raw = (value: string) => {
        const ref = /^var\((--raw-[\w-]+)\)$/.exec(value)
        return ref ? new RegExp(`${ref[1]}:\\s*([^;]+);`).exec(theme)![1].trim() : value
      }
      const token = (name: string) => raw(new RegExp(`--${name}:\\s*([^;]+);`).exec(body)![1].trim())
      const bg = rgb(token('bg'))
      const distance = (name: string) => {
        const [r, g, b, a] = rgb(token(name))
        return Math.abs([r, g, b].reduce((sum, c, i) => sum + (c * a + bg[i] * (1 - a)) - bg[i], 0))
      }
      expect(distance('active')).toBeGreaterThan(distance('hover'))
    }
  })
})
