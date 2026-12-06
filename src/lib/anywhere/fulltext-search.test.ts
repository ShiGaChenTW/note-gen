// Fork（almanac ALMNC-111.1）：指令面板「搜尋內文」純函式的單元測試。
import { describe, expect, it } from 'vitest'
import type { KnowledgeSearchCandidate } from '@/types/knowledge'
import { findFulltextMatches, highlightSegments, relatedFulltextHits, snippetAround } from './fulltext-search'

const candidate = (path: string | undefined, fragment: string, sourceType: KnowledgeSearchCandidate['sourceType'] = 'article'): KnowledgeSearchCandidate => ({
  sourceKey: `${sourceType}:${path ?? 'x'}`, sourceType, sourceId: path ?? 'x', title: '',
  fragments: [{ content: fragment }], relevanceScore: 1, updatedAt: 0, locator: { filePath: path },
})

describe('findFulltextMatches', () => {
  const articles = [
    { path: 'Projects/番茄鐘.md', article: '# 番茄鐘\n\n每天用番茄鐘工作 4 輪，番茄鐘之間休息。' },
    { path: 'Daily/2026-12-01.md', article: '今天讀了 Pomodoro 的書，想試試 番茄鐘。' },
    { path: 'Other.md', article: '完全無關' },
    { path: 'Board.canvas', article: '番茄鐘 畫布' },
  ]

  it('finds notes whose contents contain the keyword, most matches first, and skips non-notes', () => {
    const hits = findFulltextMatches(articles, '番茄鐘')
    expect(hits.map(hit => hit.path)).toEqual(['Projects/番茄鐘.md', 'Daily/2026-12-01.md'])
    expect(hits[0]).toMatchObject({ title: '番茄鐘', folder: 'Projects', count: 3, matchIndex: 2 })
    expect(hits[1]).toMatchObject({ title: '2026-12-01', folder: 'Daily', count: 1 })
  })

  it('matches case-insensitively and records the index in the original text', () => {
    const [hit] = findFulltextMatches(articles, 'pomodoro')
    expect(hit.path).toBe('Daily/2026-12-01.md')
    expect(articles[1].article.slice(hit.matchIndex!, hit.matchIndex! + 8)).toBe('Pomodoro')
    expect(hit.snippet).toContain('Pomodoro')
  })

  it('returns nothing for a blank query and honours the limit', () => {
    expect(findFulltextMatches(articles, '   ')).toEqual([])
    expect(findFulltextMatches(articles, '番茄鐘', 1)).toHaveLength(1)
  })
})

describe('snippetAround', () => {
  it('collapses whitespace and marks cut ends with an ellipsis', () => {
    const content = `${'前'.repeat(60)}\n\n關鍵字\n${'後'.repeat(200)}`
    const snippet = snippetAround(content, content.indexOf('關鍵字'), 3)
    expect(snippet.startsWith('…')).toBe(true)
    expect(snippet.endsWith('…')).toBe(true)
    expect(snippet).toContain(' 關鍵字 ')
    expect(snippet).not.toContain('\n')
  })

  it('keeps short notes whole without ellipses', () => {
    expect(snippetAround('短短的關鍵字筆記', 3, 3)).toBe('短短的關鍵字筆記')
  })

  // Fork（almanac 命令面板評審）：片段不露 Markdown 原文，清單各行用「·」分開
  it('strips Markdown syntax and separates lines with a middle dot', () => {
    const content = '# 專案規劃\n- [ ] 確認範圍\n- **排定**里程碑\n> 引用 [[會議/週會|週會]] 與 [連結](https://x.y) `code`'
    expect(snippetAround(content, content.indexOf('確認'), 2)).toBe('專案規劃 · 確認範圍 · 排定里程碑 · 引用 週會 與 連結 code')
  })
})

describe('snippetAround title', () => {
  it('drops the leading title heading so the snippet does not repeat the row title', () => {
    const content = '# 原子習慣\n\n每天進步一點點。'
    expect(snippetAround(content, content.indexOf('進步'), 2, '原子習慣')).toBe('每天進步一點點。')
  })

  it('keeps the heading when the keyword is in it', () => {
    const content = '# 原子習慣\n\n每天進步一點點。'
    expect(snippetAround(content, content.indexOf('原子'), 2, '原子習慣')).toBe('原子習慣 · 每天進步一點點。')
  })
})

describe('relatedFulltextHits', () => {
  it('keeps note results only, drops excluded and repeated paths, and uses the first fragment', () => {
    const hits = relatedFulltextHits([
      candidate('A.md', 'first\nfragment'),
      candidate('A.md', 'again'),
      candidate('B.md', 'already exact'),
      candidate(undefined, 'record', 'record'),
      candidate('C.canvas', 'canvas file'),
    ], new Set(['B.md']))
    expect(hits).toEqual([{ path: 'A.md', title: 'A', folder: '', snippet: 'first fragment' }])
  })
})

describe('highlightSegments', () => {
  it('splits every case-insensitive occurrence into match segments', () => {
    expect(highlightSegments('Note about note-taking', 'NOTE')).toEqual([
      { text: 'Note', match: true },
      { text: ' about ', match: false },
      { text: 'note', match: true },
      { text: '-taking', match: false },
    ])
  })

  it('returns the text as one plain segment without a query', () => {
    expect(highlightSegments('abc', ' ')).toEqual([{ text: 'abc', match: false }])
    expect(highlightSegments('', 'a')).toEqual([])
  })
})
