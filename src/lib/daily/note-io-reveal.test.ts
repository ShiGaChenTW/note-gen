// Fork（almanac ALMNC-119.3）：revealInFileTree 要由上往下逐層載入資料夾，
// 上層還沒載入時，底層的 loadCollapsibleFiles 找不到節點會略過，資料夾就被標成展開卻沒有子項目。
import { describe, expect, it, vi } from 'vitest'

const article = vi.hoisted(() => ({
  loaded: [] as Array<[string, boolean | undefined]>,
  reconcileLocalFile: vi.fn(() => false),
  loadCollapsibleFiles: vi.fn(async (path: string, options?: { force?: boolean }) => { article.loaded.push([path, options?.force]) }),
  loadFileTree: vi.fn(async () => {}),
  ensurePathExpanded: vi.fn(async () => {}),
}))

vi.mock('@tauri-apps/plugin-fs', () => ({ exists: vi.fn(), mkdir: vi.fn(), readTextFile: vi.fn(), writeTextFile: vi.fn() }))
vi.mock('@/lib/workspace', () => ({ getFilePathOptions: vi.fn(), getWorkspacePath: vi.fn() }))
vi.mock('@/lib/self-hosted-sync/files', () => ({ writeSelfHostedWorkspaceText: vi.fn(), deleteSelfHostedWorkspacePath: vi.fn() }))
vi.mock('@/lib/trash/runtime', () => ({ moveToAppTrash: vi.fn() }))
vi.mock('@/stores/article', () => ({ default: { getState: () => article } }))
vi.mock('@/lib/moc/app-writes', () => ({ noteAppWrite: vi.fn() }))
vi.mock('@/lib/sync/sync-push-queue', () => ({ getSyncPushQueue: () => ({ addTask: vi.fn() }) }))

const { revealInFileTree } = await import('./note-io')

describe('revealInFileTree', () => {
  it('由上往下逐層載入資料夾，只有最底層強制重讀，最後展開路徑', async () => {
    await revealInFileTree('20 Journal/21 Daily/20261116.md')
    expect(article.loaded).toEqual([['20 Journal', false], ['20 Journal/21 Daily', true]])
    expect(article.loadFileTree).not.toHaveBeenCalled()
    expect(article.ensurePathExpanded).toHaveBeenCalledWith('20 Journal/21 Daily/20261116.md')
  })
})
