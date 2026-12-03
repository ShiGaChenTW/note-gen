// Fork（almanac ALMNC-120.9）：筆記清單在專案資料夾（例如「30 Projects」「40 專案」）時的篩選分頁：進行中、有提案、已封存。
// 純函式、無 I/O。專案筆記＝frontmatter type 為 project（lib/v3-model/note.ts）。
// 分類：
//   已封存＝status 是 archived（封存流程 lib/projects/archive.ts 寫的值）、done、dropped（almanac 術語表的結束狀態）。
//   進行中＝其餘專案筆記（active、paused、valid、沒填 status……都算）。
//   有提案＝進行中裡，工作台有還在待審（status wait）的提案指向這則筆記的；同時也算進行中。
// 不是專案筆記的檔案（資料夾說明、附註）三個分頁都不列。
import { normalizeNotePath } from '@/lib/note-toolbar/note-marks'
import type { NoteListItem } from './note-list'

export type ProjectFilter = 'active' | 'proposed' | 'archived'
export const PROJECT_FILTERS: readonly ProjectFilter[] = ['active', 'proposed', 'archived']

/** 算「已封存」的 status 值（比對時不分大小寫）。 */
export const ARCHIVED_PROJECT_STATUSES: readonly string[] = ['archived', 'done', 'dropped']

/** 資料夾最後一段去掉 PARA 編號（「30 」「30-」「30_」）後是 Projects／Project／專案，就是專案資料夾。 */
export function isProjectsFolder(folder: string): boolean {
  const name = folder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').split('/').pop() ?? ''
  const bare = name.replace(/^\d+\s*[-_.]?\s*/, '').trim().toLowerCase()
  return bare === 'projects' || bare === 'project' || bare === '專案'
}

/** 專案筆記的分類；不是專案筆記回傳 null。 */
export function projectStatusGroup(frontmatter: Record<string, unknown> | null | undefined): 'active' | 'archived' | null {
  if (!frontmatter) return null
  const type = typeof frontmatter.type === 'string' ? frontmatter.type.trim().toLowerCase() : ''
  if (type !== 'project') return null
  const status = typeof frontmatter.status === 'string' ? frontmatter.status.trim().toLowerCase() : ''
  return ARCHIVED_PROJECT_STATUSES.includes(status) ? 'archived' : 'active'
}

/** 工作台提案（lib/decide/project.ts 的 DecideItem）裡用得到的欄位。 */
export interface PendingProposalLike {
  status: string
  preview: { type: string, path?: string, targetPath?: string }
  notePaths?: readonly string[]
  changes?: ReadonlyArray<{ target: string, path: string }>
}

/** 還在待審（wait）的提案指向哪些筆記：改檔／搬移的目標、清理提案涵蓋的筆記、接受後會改到的筆記。 */
export function pendingProposalNotePaths(items: readonly PendingProposalLike[]): Set<string> {
  const paths = new Set<string>()
  const add = (path: string | undefined) => {
    if (path) paths.add(normalizeNotePath(path))
  }
  for (const item of items) {
    if (item.status !== 'wait') continue
    if (item.preview.type === 'file') {
      add(item.preview.path)
      add(item.preview.targetPath)
    }
    item.notePaths?.forEach(add)
    item.changes?.forEach(change => { if (change.target === 'note') add(change.path) })
  }
  return paths
}

export interface ProjectFilterResult {
  lists: Record<ProjectFilter, NoteListItem[]>
  counts: Record<ProjectFilter, number>
}

/** 依分類拆清單（保持原順序），附每個分頁的數字。 */
export function filterProjectNotes(
  items: readonly NoteListItem[],
  frontmatterOf: (path: string) => Record<string, unknown> | null | undefined,
  pendingPaths: ReadonlySet<string>,
): ProjectFilterResult {
  const lists: Record<ProjectFilter, NoteListItem[]> = { active: [], proposed: [], archived: [] }
  for (const item of items) {
    const group = projectStatusGroup(frontmatterOf(item.path))
    if (!group) continue
    lists[group].push(item)
    if (group === 'active' && pendingPaths.has(normalizeNotePath(item.path))) lists.proposed.push(item)
  }
  return { lists, counts: { active: lists.active.length, proposed: lists.proposed.length, archived: lists.archived.length } }
}
