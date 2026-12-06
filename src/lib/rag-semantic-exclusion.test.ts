// Fork（almanac ALMNC-111.10）：資料夾排除語意檢索的判斷、清單切換與查詢結果過濾。
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_EXCLUDED_RAG_PATHS,
  filterSemanticSearchResults,
  isExcludedPathListed,
  isPathExcludedFromSemanticSearch,
  toggleExcludedPath,
} from './rag-retrieval-policy'

describe('isPathExcludedFromSemanticSearch', () => {
  it('沒有排除清單時一律不排除', () => {
    expect(isPathExcludedFromSemanticSearch('Private/a.md', [])).toBe(false)
    expect(isPathExcludedFromSemanticSearch('Private/a.md', undefined)).toBe(false)
    expect(isPathExcludedFromSemanticSearch('Private/a.md', null)).toBe(false)
  })

  it('路徑前綴與子資料夾都算排除', () => {
    const excluded = ['Archive/2025']
    expect(isPathExcludedFromSemanticSearch('Archive/2025', excluded)).toBe(true)
    expect(isPathExcludedFromSemanticSearch('Archive/2025/a.md', excluded)).toBe(true)
    expect(isPathExcludedFromSemanticSearch('Archive/2025/q1/deep/b.md', excluded)).toBe(true)
  })

  it('同名前綴但不同資料夾不排除', () => {
    const excluded = ['Archive/2025']
    expect(isPathExcludedFromSemanticSearch('Archive/2025-old/a.md', excluded)).toBe(false)
    expect(isPathExcludedFromSemanticSearch('Archive/a.md', excluded)).toBe(false)
    expect(isPathExcludedFromSemanticSearch('Notes/a.md', excluded)).toBe(false)
  })

  it('大小寫與分隔符不影響判斷', () => {
    expect(isPathExcludedFromSemanticSearch('private\\Diary\\a.md', ['Private/diary'])).toBe(true)
    expect(isPathExcludedFromSemanticSearch('./PRIVATE/diary/a.md', ['/private\\Diary/'])).toBe(true)
  })

  it('預設排除清單維持原本規則', () => {
    expect(isPathExcludedFromSemanticSearch('skills/x.md', DEFAULT_EXCLUDED_RAG_PATHS)).toBe(true)
    expect(isPathExcludedFromSemanticSearch('Notes/x.md', DEFAULT_EXCLUDED_RAG_PATHS)).toBe(false)
  })
})

describe('isExcludedPathListed', () => {
  it('只認明列的資料夾，不認父資料夾', () => {
    expect(isExcludedPathListed('Private', ['private/'])).toBe(true)
    expect(isExcludedPathListed('Private/Sub', ['Private'])).toBe(false)
    expect(isExcludedPathListed('', ['Private'])).toBe(false)
  })
})

describe('toggleExcludedPath', () => {
  it('加入時正規化路徑並保留其他項目順序', () => {
    expect(toggleExcludedPath(['.git', 'skills'], 'Private\\Diary/', true)).toEqual(['.git', 'skills', 'Private/Diary'])
  })

  it('重複加入不會產生重複項目', () => {
    expect(toggleExcludedPath(['private/diary'], 'Private/Diary', true)).toEqual(['Private/Diary'])
  })

  it('移除時忽略大小寫與分隔符', () => {
    expect(toggleExcludedPath(['.git', 'private\\diary', 'skills'], 'Private/Diary', false)).toEqual(['.git', 'skills'])
  })

  it('空路徑不改變清單', () => {
    expect(toggleExcludedPath(['.git'], '', true)).toEqual(['.git'])
  })
})

describe('filterSemanticSearchResults', () => {
  const results = [
    { filepath: 'Notes/a.md' },
    { filepath: 'Private/old.md' },
    { filepath: 'Private/Sub/older.md' },
  ]

  it('濾掉被排除資料夾殘留的向量結果', () => {
    expect(filterSemanticSearchResults(results, r => r.filepath, ['private'])).toEqual([{ filepath: 'Notes/a.md' }])
  })

  it('沒有排除清單時結果不變', () => {
    expect(filterSemanticSearchResults(results, r => r.filepath, [])).toEqual(results)
  })
})
