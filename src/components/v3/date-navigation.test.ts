// @vitest-environment jsdom
import React, { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { DateCell } from './date-navigation'

it('combines today, selection and content independently in a date cell', () => {
  vi.stubGlobal('React', React)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    act(() => root.render(createElement(DateCell, { day: '19', today: true, selected: true, hasContent: true })))
    const cell = host.querySelector('button')!
    // ALMNC-120 S4：選中＝brand 實心＋brand-ink 字（選中蓋過今天的內框）
    expect(cell.classList).toContain('bg-brand')
    expect(cell.classList).toContain('text-brand-ink')
    expect(cell.classList).not.toContain('ring-brand')
    expect(cell.className).not.toContain('selected-raised')
    expect(cell.classList).toContain('tabular-nums')
    expect(cell.getAttribute('aria-current')).toBe('date')
    expect(cell.querySelector('[data-date-number]')?.classList).toContain('font-semibold')
    expect(cell.firstElementChild?.hasAttribute('data-date-today')).toBe(true)
    expect(cell.firstElementChild?.classList).toContain('size-1')
    expect(cell.firstElementChild?.classList).not.toContain('bg-current')
    // 有內容＝4px 點
    expect(cell.querySelector('[data-date-content]')?.classList).toContain('size-1')
    expect(cell.querySelector('[data-date-content]')?.classList).toContain('bg-current')
    // 今天（沒選中）＝1px brand 內框＋brand 字
    act(() => root.render(createElement(DateCell, { day: '19', today: true })))
    expect(cell.classList).toContain('ring-brand')
    expect(cell.classList).toContain('ring-inset')
    expect(cell.classList).toContain('text-brand')
    expect(cell.classList).not.toContain('bg-brand')
    act(() => root.render(createElement(DateCell, { day: '20' })))
    expect(cell.classList).not.toContain('bg-brand')
    expect(cell.classList).not.toContain('ring-brand')
    expect(cell.classList).toContain('text-muted-ink')
    expect(cell.getAttribute('aria-current')).toBeNull()
    expect(cell.querySelector('[data-date-content]')?.classList).not.toContain('bg-current')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
