// Fork（almanac ALMNC-122.11）：接受提案前存還原點（筆記庫本機 git 版本）。
import { describe, expect, it, vi } from 'vitest'
import { restorePointSummary, saveRestorePoint, type RestorePointDeps } from './restore-point'

function deps(overrides: Partial<RestorePointDeps> = {}): RestorePointDeps {
  return { workspaceRoot: async () => '/vault', enabled: async () => true, commit: vi.fn(async () => null), ...overrides }
}

describe('saveRestorePoint', () => {
  it('開了版本管理：寫入前把目前的變更收成一筆版本', async () => {
    const d = deps()
    expect(await saveRestorePoint('步行與健康.md', d)).toBe(true)
    expect(d.commit).toHaveBeenCalledWith('/vault', restorePointSummary('步行與健康.md'))
    expect(restorePointSummary('a')).toBe('接受提案前的還原點：a')
  })

  it('沒開版本管理、不在桌面 App：不存（靠操作紀錄退回）', async () => {
    const off = deps({ enabled: async () => false })
    expect(await saveRestorePoint('a', off)).toBe(false)
    expect(off.commit).not.toHaveBeenCalled()
    const browser = deps({ workspaceRoot: async () => null })
    expect(await saveRestorePoint('a', browser)).toBe(false)
    expect(browser.commit).not.toHaveBeenCalled()
  })

  it('存失敗不擋接受', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(await saveRestorePoint('a', deps({ commit: async () => { throw new Error('git busy') } }))).toBe(false)
    warn.mockRestore()
  })
})
