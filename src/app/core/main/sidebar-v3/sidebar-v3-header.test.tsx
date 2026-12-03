// @vitest-environment jsdom
// Fork（almanac ALMNC-120.3）：側欄頂端——紅綠燈列是拖曳區、按鈕排除在外；macOS 留 76px 給紅綠燈；第二列只有字標。
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import zhTWBase from '../../../../../messages/zh-TW.json'
import commonZhTW from '../../../../../messages/common/zh-TW.json'
import { useUiModeStore } from '@/lib/fork-ui'
import { useSidebarStore } from '@/stores/sidebar'
import { SidebarV3Header } from './sidebar-v3-header'

vi.mock('@tauri-apps/plugin-os', () => ({ platform: () => 'macos' }))
vi.mock('@/lib/check', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/check')>()), isMobileDevice: () => false }))

const zhTW = { ...zhTWBase, common: commonZhTW }

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('React', React)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  useUiModeStore.setState({ mode: 'v3' })
  useSidebarStore.setState({ leftSidebarVisible: true, centerPanelVisible: true, rightSidebarVisible: true })
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

async function render() {
  const providerProps = { locale: 'zh-TW', messages: zhTW, timeZone: 'Asia/Taipei', children: React.createElement(SidebarV3Header) }
  await act(async () => root.render(React.createElement(NextIntlClientProvider, providerProps)))
}

it('reserves the traffic-light space in a 48px drag row and keeps its buttons out of the drag region', async () => {
  await render()
  const chrome = host.querySelector<HTMLElement>('[data-sidebar-chrome]')!
  expect(chrome.hasAttribute('data-tauri-drag-region')).toBe(true)
  expect(chrome.className).toContain('h-12')
  expect(chrome.className).toContain('pl-[76px]')
  for (const button of host.querySelectorAll('button')) {
    expect(button.closest('[data-tauri-drag-region="false"]'), button.getAttribute('aria-label') ?? '').not.toBeNull()
  }
  expect([...host.querySelectorAll('button')].map(b => b.getAttribute('aria-label'))).toContain(zhTW.navigation.hideLeftSidebar)
})

it('shows only the wordmark under the traffic-light row: no vault switcher, no 新增資料源 button', async () => {
  await render()
  const wordmark = host.querySelector<HTMLElement>('[data-sidebar-wordmark]')!
  expect(wordmark.hasAttribute('data-tauri-drag-region')).toBe(true)
  expect(wordmark.querySelector('button')).toBeNull()
  expect(host.querySelector('#onboarding-target-record-toolbar')).toBeNull()
  expect(host.querySelectorAll('button')).toHaveLength(2)
})
