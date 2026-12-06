// Fork（almanac ALMNC-111.2）：瀏覽器剪藏（Classic #37）的 V3 入口在一般分頁；
// 讀寫的是同一組 get/set_web_clipper_enabled 指令（記錄分頁用的那組），classic 下不重複顯示。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderV3, screen, waitFor } from '@/test/render-v3'
import { WebClipperSection } from './web-clipper-section'

const tauri = vi.hoisted(() => ({
  getIdentifier: vi.fn<() => Promise<string>>(),
  invoke: vi.fn<(command: string, args?: unknown) => Promise<unknown>>(),
  openUrl: vi.fn<(url: string) => Promise<void>>(),
}))

vi.mock('@tauri-apps/api/app', () => ({ getIdentifier: tauri.getIdentifier }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: tauri.invoke }))
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: tauri.openUrl }))

const toggle = () => screen.getByRole('switch', { name: '啟用瀏覽器剪藏' })

beforeEach(() => {
  vi.clearAllMocks()
  tauri.getIdentifier.mockResolvedValue('tw.scottchen.NoteGen')
  tauri.invoke.mockImplementation(async command => command === 'get_web_clipper_status' ? { enabled: false, ready: true, port: 37421 } : undefined)
  tauri.openUrl.mockResolvedValue()
})

describe('一般分頁：瀏覽器剪藏入口（ALMNC-111.2）', () => {
  it('V3 顯示啟用開關與安裝入口，開關讀既有狀態、切換寫回同一個設定', async () => {
    const { user } = renderV3(<WebClipperSection />)

    expect(screen.getByText('瀏覽器剪藏')).toBeInTheDocument()
    await waitFor(() => expect(toggle()).toBeEnabled())
    expect(tauri.invoke).toHaveBeenCalledWith('get_web_clipper_status')
    expect(toggle()).not.toBeChecked()

    await user.click(toggle())
    await waitFor(() => expect(tauri.invoke).toHaveBeenCalledWith('set_web_clipper_enabled', { enabled: true }))
    expect(toggle()).toBeChecked()

    await user.click(screen.getByRole('button', { name: '前往官網下載' }))
    await waitFor(() => expect(tauri.openUrl).toHaveBeenCalledWith('https://notegen.top/cn/web-clipper/download'))
  })

  it('classic 不顯示（classic 在記錄分頁）', () => {
    renderV3(<WebClipperSection />, { mode: 'classic' })
    expect(screen.queryByText('瀏覽器剪藏')).not.toBeInTheDocument()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    expect(tauri.invoke).not.toHaveBeenCalled()
  })
})
