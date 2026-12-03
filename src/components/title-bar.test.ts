// @vitest-environment jsdom
// Fork（almanac ALMNC-54.18）：標題列左上的＋在 V3 打開新增資料源（和側欄↓同一個對話框），classic 照舊開記錄對話框。
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import zhTWBase from '../../messages/zh-TW.json'
import commonZhTW from '../../messages/common/zh-TW.json'
import emitter from '@/lib/emitter'
import { useUiModeStore } from '@/lib/fork-ui'
import { TitleBar } from './title-bar'

vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'macos' }))
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => ({}) }))
vi.mock('@/lib/check', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/check')>()), isMobileDevice: () => false }))
vi.mock('./plugins/plugin-title-bar', () => ({ PluginTitleBar: () => null }))
vi.mock('./pin-toggle', () => ({ PinToggle: () => null }))
vi.mock('./app-status', () => ({ default: () => null }))
vi.mock('@/components/wiki/use-wiki-navigation', () => ({ useWikiNavigation: () => ({ openFolder: async () => {} }) }))

await vi.hoisted(async () => {
  vi.stubGlobal('React', (await import('react')).default)
  // Node's optional localStorage global can shadow jsdom's Storage.
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  })
})

const zhTW = { ...zhTWBase, common: commonZhTW }

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('React', React)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  useUiModeStore.setState({ mode: 'v3' })
})

async function clickPlus() {
  const providerProps = { locale: 'zh-TW', messages: zhTW, timeZone: 'Asia/Taipei', children: React.createElement(TitleBar) }
  await act(async () => root.render(React.createElement(NextIntlClientProvider, providerProps)))
  const plus = host.querySelector<HTMLButtonElement>('#onboarding-target-record-toolbar button')!
  const opened = vi.fn()
  emitter.on('unified-record-open', opened)
  await act(async () => plus.click())
  emitter.off('unified-record-open', opened)
  return { plus, opened }
}

// Fork（almanac ALMNC-120.3）：V3 macOS 不畫全寬標題列；「＋ 新增資料源」搬到側欄頂端（sidebar-v3-header.test.tsx），其他按鈕搬到右欄頂列（v3-top-bar.test.tsx）。
it('renders no full-width title bar in V3 on macOS', async () => {
  useUiModeStore.setState({ mode: 'v3' })
  const providerProps = { locale: 'zh-TW', messages: zhTW, timeZone: 'Asia/Taipei', children: React.createElement(TitleBar) }
  await act(async () => root.render(React.createElement(NextIntlClientProvider, providerProps)))
  expect(host.querySelector('[data-tauri-drag-region]')).toBeNull()
  expect(host.querySelectorAll('button')).toHaveLength(0)
})

it('keeps the drag strip for the first-run setup screen in V3', async () => {
  useUiModeStore.setState({ mode: 'v3' })
  const providerProps = { locale: 'zh-TW', messages: zhTW, timeZone: 'Asia/Taipei', children: React.createElement(TitleBar, { minimal: true }) }
  await act(async () => root.render(React.createElement(NextIntlClientProvider, providerProps)))
  expect(host.querySelector('[data-tauri-drag-region]')).not.toBeNull()
})

it('keeps the record dialog behind the ＋ in classic', async () => {
  useUiModeStore.setState({ mode: 'classic' })
  const { plus, opened } = await clickPlus()
  expect(plus.getAttribute('aria-label')).toBe(zhTW.record.mark.unified.title)
  expect(opened).toHaveBeenCalledTimes(1)
  expect(opened.mock.calls[0][0]).toBeUndefined()
})


// Fork（almanac ALMNC-83.1）：V3 下 LLM Wiki 入口隱藏；classic 照舊有「開啟 Wiki 資料夾」。
async function hasWikiButton() {
  const providerProps = { locale: 'zh-TW', messages: zhTW, timeZone: 'Asia/Taipei', children: React.createElement(TitleBar) }
  await act(async () => root.render(React.createElement(NextIntlClientProvider, providerProps)))
  return [...host.querySelectorAll('button')].some(button => button.getAttribute('aria-label') === zhTW.wiki.open)
}

it('hides the LLM Wiki button in V3 and keeps it in classic', async () => {
  useUiModeStore.setState({ mode: 'v3' })
  expect(await hasWikiButton()).toBe(false)
  useUiModeStore.setState({ mode: 'classic' })
  expect(await hasWikiButton()).toBe(true)
})
