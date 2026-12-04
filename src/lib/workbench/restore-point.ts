// Fork（almanac ALMNC-122.11）：工作台接受提案前先存還原點。
// 重用筆記庫本機 git 版本（ADR 0003，lib/git-versions）：這個工作區開了版本管理，就在寫入前把目前所有已追蹤的變更收成一筆版本，
// 接受前的內容一定在歷史裡（筆記的版本歷史可以退回）；沒有變更時 HEAD 就是接受前的內容，不另建空版本。
// 沒開版本管理（或不在桌面 App）時不另存：接受本來就記成操作（ops 表，寫入前後全文），工作台的「復原 Z」、
// 段落焦點模式的 R 與設定裡的活動紀錄都能退回。存還原點失敗只記錯，不擋接受。
export interface RestorePointDeps {
  workspaceRoot: () => Promise<string | null>
  enabled: (workspaceRoot: string) => Promise<boolean>
  commit: (workspaceRoot: string, summary: string) => Promise<unknown>
}

/** 還原點版本的說明文字（版本歷史上看得到）。 */
export function restorePointSummary(title: string): string {
  return `接受提案前的還原點：${title}`
}

const defaultDeps: RestorePointDeps = {
  workspaceRoot: async () => {
    const { isTauri } = await import('@tauri-apps/api/core')
    if (!isTauri()) return null
    const { getWorkspaceAbsolutePath } = await import('@/lib/workspace')
    return (await getWorkspaceAbsolutePath()) || null
  },
  enabled: async root => (await (await import('@/lib/git-versions/workspace-settings')).getGitVersionWorkspaceSettings(root)).enabled,
  // GitVersionKind 只有提示詞版本與自動快照兩種；還原點是「所有已追蹤的變更」，同自動快照。
  commit: async (root, summary) => (await import('@/lib/git-versions/commands')).commitGitVersion(root, summary, 'auto-snapshot'),
}

/** 存還原點；回傳有沒有用 git 版本存（false＝沒開版本管理或失敗，靠操作紀錄退回）。 */
export async function saveRestorePoint(title: string, deps: RestorePointDeps = defaultDeps): Promise<boolean> {
  try {
    const root = await deps.workspaceRoot()
    if (!root || !await deps.enabled(root)) return false
    await deps.commit(root, restorePointSummary(title))
    return true
  } catch (error) {
    console.warn('[workbench] restore point skipped:', error)
    return false
  }
}
