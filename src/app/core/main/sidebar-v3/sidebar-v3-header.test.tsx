// @vitest-environment jsdom
// Fork（almanac ALMNC-120.3）：側欄頂端——紅綠燈列是拖曳區、按鈕排除在外；macOS 留 76px 給紅綠燈；「＋ 新增資料源」從標題列搬來。
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import zhTWBase from '../../../../../messages/zh-TW.json'
import commonZhTW from '../../../../../messages/common/zh-TW.json'
import emitter from '@/lib/emitter'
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

it('opens 新增資料源 from the full-width button at the top of the sidebar', async () => {
  await render()
  const add = host.querySelector<HTMLButtonElement>('#onboarding-target-record-toolbar button')!
  expect(add.getAttribute('aria-label')).toBe(zhTW.workbench.quick.addSource)
  expect(add.textContent).toContain('新增資料源')
  const opened = vi.fn()
  emitter.on('unified-record-open', opened)
  await act(async () => add.click())
  emitter.off('unified-record-open', opened)
  expect(opened).toHaveBeenCalledWith({ target: 'source' })
})
