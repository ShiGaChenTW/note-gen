// @vitest-environment jsdom
// Fork（almanac ALMNC-124）：設定 > 夥伴的主題發現排程開關——只在 V3、預設關閉、切換寫進 store；排程服務的到期判斷。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUiModeStore } from '@/lib/fork-ui'
import { useTopicDiscoveryStore, TOPIC_SCAN_INTERVAL_MS } from '@/lib/moc/topic-discovery-store'
import useSettingStore from '@/stores/setting'
import useVaultIndexStore from '@/stores/vault-index'
import en from '../../../../../messages/en.json'

vi.mock('next-intl', async importOriginal => {
  const intl = await importOriginal<typeof import('next-intl')>()
  return {
    ...intl,
    useLocale: () => 'en',
    useTranslations: (namespace?: string) => intl.createTranslator({ locale: 'en', messages: en, namespace: namespace as never }),
  }
})

import { TopicDiscoverySettings } from './topic-discovery-settings'
import { shouldRunScheduledScan } from '../../main/moc/topic-discovery-service'

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>
beforeEach(() => {
  Object.assign(globalThis, {
    React, IS_REACT_ACT_ENVIRONMENT: true,
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
  })
  useTopicDiscoveryStore.setState({ dismissed: {}, scheduleEnabled: false, lastScanAt: {} })
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

describe('TopicDiscoverySettings', () => {
  it('classic 不顯示', async () => {
    useUiModeStore.setState({ mode: 'classic' })
    await act(async () => root.render(React.createElement(TopicDiscoverySettings)))
    expect(container.textContent).toBe('')
  })

  it('V3 顯示開關，預設關閉；點了寫進 store，再點關回去', async () => {
    useUiModeStore.setState({ mode: 'v3' })
    await act(async () => root.render(React.createElement(TopicDiscoverySettings)))
    expect(container.textContent).toContain(en.topicDiscovery.settings.schedule)
    const toggle = container.querySelector<HTMLButtonElement>('#topic-discovery-schedule')!
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    await act(async () => toggle.click())
    expect(useTopicDiscoveryStore.getState().scheduleEnabled).toBe(true)
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    await act(async () => toggle.click())
    expect(useTopicDiscoveryStore.getState().scheduleEnabled).toBe(false)
  })
})

describe('shouldRunScheduledScan', () => {
  const now = 5 * TOPIC_SCAN_INTERVAL_MS
  beforeEach(() => {
    useSettingStore.setState({ workspacePath: '/vault' })
    useVaultIndexStore.setState({ status: 'ready' })
  })

  it('開關關著不跑；打開、沒掃過才跑；一天內掃過不跑', () => {
    expect(shouldRunScheduledScan(now)).toBe(false)
    useTopicDiscoveryStore.setState({ scheduleEnabled: true })
    expect(shouldRunScheduledScan(now)).toBe(true)
    useTopicDiscoveryStore.setState({ lastScanAt: { '/vault': now - 1000 } })
    expect(shouldRunScheduledScan(now)).toBe(false)
  })

  it('筆記庫索引還沒好不跑', () => {
    useTopicDiscoveryStore.setState({ scheduleEnabled: true })
    useVaultIndexStore.setState({ status: 'loading' as never })
    expect(shouldRunScheduledScan(now)).toBe(false)
  })
})
