// @vitest-environment jsdom
// Fork（almanac ALMNC-120.3）：V3 右欄頂列——整列是拖曳區、按鈕排除在外；側欄收起時接手側欄開關與設定，並留出紅綠燈的寬度。
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import zhTWBase from '../../../../messages/zh-TW.json'
import commonZhTW from '../../../../messages/common/zh-TW.json'
import { useSidebarStore } from '@/stores/sidebar'
import useArticleStore from '@/stores/article'
import { V3TopBar, V3_TRAFFIC_LIGHT_INSET_PX, currentFolderName } from './v3-top-bar'

vi.mock('@/components/plugins/plugin-title-bar', () => ({ PluginTitleBar: () => null }))
vi.mock('@/components/pin-toggle', () => ({ PinToggle: () => null }))
vi.mock('@/components/app-status', () => ({ default: () => null }))
vi.mock('./mark/control-text', () => ({ ControlText: () => null }))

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
})

async function render(props: { left: number, reserveTrafficLights: boolean }) {
  const providerProps = { locale: 'zh-TW', messages: zhTW, timeZone: 'Asia/Taipei', children: React.createElement(V3TopBar, props) }
  await act(async () => root.render(React.createElement(NextIntlClientProvider, providerProps)))
  const bar = host.querySelector<HTMLElement>('[data-v3-top-bar]')!
  const labels = [...host.querySelectorAll('button')].map(button => button.getAttribute('aria-label'))
  return { bar, labels }
}

it('is a 48px drag region whose buttons are excluded from dragging', async () => {
  useSidebarStore.setState({ leftSidebarVisible: true, centerPanelVisible: true, rightSidebarVisible: true })
  const { bar } = await render({ left: 241, reserveTrafficLights: false })
  expect(bar.hasAttribute('data-tauri-drag-region')).toBe(true)
  expect(bar.className).toContain('h-12')
  expect(bar.style.left).toBe('241px')
  for (const button of bar.querySelectorAll('button')) {
    expect(button.closest('[data-tauri-drag-region="false"]'), button.getAttribute('aria-label') ?? '').not.toBeNull()
  }
})

it('keeps the left-sidebar toggle and settings in the sidebar while it is open', async () => {
  useSidebarStore.setState({ leftSidebarVisible: true, centerPanelVisible: true, rightSidebarVisible: true })
  const { labels } = await render({ left: 241, reserveTrafficLights: false })
  expect(labels).not.toContain(zhTW.navigation.hideLeftSidebar)
  expect(labels).not.toContain(zhTW.common.settings)
  expect(labels).toContain(zhTW.navigation.hideCenterPanel)
  expect(labels).toContain(zhTW.navigation.hideRightSidebar)
})

it('takes over the left-sidebar toggle and settings, and clears the traffic lights, when the sidebar is hidden', async () => {
  useSidebarStore.setState({ leftSidebarVisible: false, centerPanelVisible: true, rightSidebarVisible: true })
  const { bar, labels } = await render({ left: 0, reserveTrafficLights: true })
  expect(labels).toContain(zhTW.navigation.showLeftSidebar)
  expect(labels).toContain(zhTW.common.settings)
  expect(bar.style.paddingLeft).toBe(`${V3_TRAFFIC_LIGHT_INSET_PX}px`)
})

it('shows the vault and the current folder as the breadcrumb', async () => {
  useSidebarStore.setState({ leftSidebarVisible: true, centerPanelVisible: true, rightSidebarVisible: true })
  useArticleStore.setState({ activeFilePath: '60 Notes/側欄改版.md' })
  const { bar } = await render({ left: 241, reserveTrafficLights: false })
  const crumb = bar.querySelector('nav')!
  expect(crumb.getAttribute('aria-label')).toBe(zhTW.sidebarV3.breadcrumb)
  expect(crumb.textContent).toContain('60 Notes')
  useArticleStore.setState({ activeFilePath: '' })
})

it('derives the folder name from the active file path', () => {
  expect(currentFolderName('')).toBe('')
  expect(currentFolderName('note.md')).toBe('')
  expect(currentFolderName('20 Journal/2026/12-03.md')).toBe('2026')
})
