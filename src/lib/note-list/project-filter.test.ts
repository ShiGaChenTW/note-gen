// Fork（almanac ALMNC-120.9）：專案資料夾篩選分頁的分類規則與數字。
import { describe, expect, it } from 'vitest'
import { filterProjectNotes, isProjectsFolder, pendingProposalNotePaths, projectStatusGroup, type PendingProposalLike } from './project-filter'
import type { NoteListItem } from './note-list'

const item = (path: string): NoteListItem => ({ path, title: path.split('/').pop()!.replace(/\.md$/, ''), folder: '30 Projects', mtime: 0 })

describe('isProjectsFolder', () => {
  it('認得 PARA 編號的專案資料夾（英文、中文）', () => {
    expect(isProjectsFolder('30 Projects')).toBe(true)
    expect(isProjectsFolder('/30 Projects/')).toBe(true)
    expect(isProjectsFolder('Projects')).toBe(true)
    expect(isProjectsFolder('30-projects')).toBe(true)
    expect(isProjectsFolder('40 專案')).toBe(true)
    expect(isProjectsFolder('Work/30 Projects')).toBe(true)
  })
  it('其他資料夾、專案底下的子資料夾、根目錄都不算', () => {
    expect(isProjectsFolder('')).toBe(false)
    expect(isProjectsFolder('20 Areas')).toBe(false)
    expect(isProjectsFolder('30 Projects/電子紙')).toBe(false)
    expect(isProjectsFolder('Side Projects')).toBe(false)
  })
})

describe('projectStatusGroup', () => {
  it('只有 type: project 是專案筆記', () => {
    expect(projectStatusGroup(null)).toBeNull()
    expect(projectStatusGroup({ type: 'knowledge', status: 'archived' })).toBeNull()
    expect(projectStatusGroup({ title: '無類型' })).toBeNull()
  })
  it('archived、done、dropped 算已封存（不分大小寫）', () => {
    expect(projectStatusGroup({ type: 'project', status: 'archived' })).toBe('archived')
    expect(projectStatusGroup({ type: 'project', status: 'done' })).toBe('archived')
    expect(projectStatusGroup({ type: 'Project', status: ' Dropped ' })).toBe('archived')
  })
  it('active、paused、valid、沒填 status 都算進行中', () => {
    for (const status of ['active', 'paused', 'valid', undefined, '']) {
      expect(projectStatusGroup({ type: 'project', status })).toBe('active')
    }
  })
})

describe('pendingProposalNotePaths', () => {
  it('收集待審提案指向的筆記：改檔目標、搬移目標、清理涵蓋、會改到的筆記', () => {
    const items: PendingProposalLike[] = [
      { status: 'wait', preview: { type: 'file', path: '/30 Projects/A.md', targetPath: '30 Projects/B.md' } },
      { status: 'wait', preview: { type: 'newNote' }, notePaths: ['30 Projects/C.md'] },
      { status: 'wait', preview: { type: 'job' }, changes: [{ target: 'note', path: '30 Projects/D.md' }, { target: 'memory', path: 'memory/E.md' }] },
      { status: 'discussing', preview: { type: 'file', path: '30 Projects/F.md' } },
    ]
    expect([...pendingProposalNotePaths(items)].sort()).toEqual(['30 Projects/A.md', '30 Projects/B.md', '30 Projects/C.md', '30 Projects/D.md'])
  })
})

describe('filterProjectNotes', () => {
  const frontmatter: Record<string, Record<string, unknown> | null> = {
    '30 Projects/進行中.md': { type: 'project', status: 'active' },
    '30 Projects/暫停.md': { type: 'project', status: 'paused' },
    '30 Projects/舊.md': { type: 'project', status: 'valid' },
    '30 Projects/無狀態.md': { type: 'project' },
    '30 Projects/封存.md': { type: 'project', status: 'archived' },
    '30 Projects/完成.md': { type: 'project', status: 'done' },
    '30 Projects/放棄.md': { type: 'project', status: 'dropped' },
    '30 Projects/說明.md': null,
    '30 Projects/知識.md': { type: 'knowledge' },
  }
  const items = Object.keys(frontmatter).map(item)

  it('依 status 分進行中與已封存，非專案筆記不列，順序不變', () => {
    const result = filterProjectNotes(items, path => frontmatter[path], new Set())
    expect(result.lists.active.map(note => note.title)).toEqual(['進行中', '暫停', '舊', '無狀態'])
    expect(result.lists.archived.map(note => note.title)).toEqual(['封存', '完成', '放棄'])
    expect(result.counts).toEqual({ active: 4, proposed: 0, archived: 3 })
  })

  it('有提案＝進行中裡有待審提案的（同時仍算進行中）；已封存的有提案也不列', () => {
    const pending = new Set(['30 Projects/暫停.md', '30 Projects/封存.md', '30 Projects/說明.md'])
    const result = filterProjectNotes(items, path => frontmatter[path], pending)
    expect(result.lists.proposed.map(note => note.title)).toEqual(['暫停'])
    expect(result.counts).toEqual({ active: 4, proposed: 1, archived: 3 })
  })
})
