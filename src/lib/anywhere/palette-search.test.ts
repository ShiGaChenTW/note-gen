import { describe, expect, it } from 'vitest'
import {
  buildPaletteSections, canHandOff, looksLikeRequest, paletteFolderLabel, cyclePartner, handOffText, notePreviewLines, noteTitleParts, parsePaletteQuery, pickPartner, scorePaletteItem, type PaletteItem,
} from './palette-search'

const cmd = (id: string, title: string, extra: Partial<PaletteItem> = {}): PaletteItem => ({ id, kind: 'command', title, ...extra })
const note = (path: string, mtime = 0, extra: Partial<PaletteItem> = {}): PaletteItem => ({ id: `note:${path}`, kind: 'note', title: noteTitleParts(path).title, subtitle: noteTitleParts(path).folder, mtime, ...extra })
const plugin = (id: string, title: string): PaletteItem => ({ id, kind: 'plugin', title, subtitle: 'My Plugin' })

describe('scorePaletteItem', () => {
  it('ranks exact > prefix > word start > substring > subsequence', () => {
    const q = 'plan'
    const scores = ['plan', 'plan today', 'my plan', 'airplane', 'p-l-a-n'].map(title => scorePaletteItem(cmd('x', title), q))
    expect(scores[0]).toBeGreaterThan(scores[1])
    expect(scores[1]).toBeGreaterThan(scores[2])
    expect(scores[2]).toBeGreaterThan(scores[3])
    expect(scores[3]).toBeGreaterThan(scores[4])
    expect(scores[4]).toBeGreaterThan(0)
  })

  it('requires every whitespace-separated token to match', () => {
    const item = note('專案/預算表.md')
    expect(scorePaletteItem(item, '預算 專案')).toBeGreaterThan(0)
    expect(scorePaletteItem(item, '預算 不存在')).toBe(0)
  })

  it('matches keywords and subtitle at lower weight than the title', () => {
    const viaTitle = scorePaletteItem(cmd('a', 'budget'), 'budget')
    const viaKeyword = scorePaletteItem(cmd('b', 'sheet', { keywords: ['budget'] }), 'budget')
    const viaSubtitle = scorePaletteItem(cmd('c', 'sheet', { subtitle: 'budget' }), 'budget')
    expect(viaTitle).toBeGreaterThan(viaKeyword)
    expect(viaKeyword).toBeGreaterThan(viaSubtitle)
    expect(viaSubtitle).toBeGreaterThan(0)
  })

  it('ignores case and full-width forms', () => {
    expect(scorePaletteItem(cmd('a', 'Open Settings'), 'ＯＰＥＮ')).toBeGreaterThan(0)
  })
})

describe('buildPaletteSections', () => {
  const items = [
    cmd('c1', '開啟設定'),
    cmd('c2', '新對話'),
    plugin('p1', '預算匯出'),
    note('專案/預算表.md', 100),
    note('日誌/2026-11-18.md', 300),
    note('專案/預算草稿.md', 200),
  ]

  // Fork（almanac 命令面板評審）：空查詢先列最近的筆記、畫布（「我剛剛在做什麼」），最後是前三個主頁；其他指令與外掛命令要搜尋或用「>」
  it('shows recent notes first, then the first three home pages in order, for an empty query', () => {
    const withHome = [
      ...items,
      cmd('h4', '前往日誌', { homeRank: 3 }), cmd('h2', '前往工作台', { homeRank: 1 }),
      cmd('h1', '前往總覽', { homeRank: 0 }), cmd('h3', '前往行事曆', { homeRank: 2 }),
    ]
    const sections = buildPaletteSections(withHome, '  ')
    expect(sections.map(s => s.kind)).toEqual(['note', 'command'])
    expect(sections[0].items.map(i => i.title)).toEqual(['2026-11-18', '預算草稿', '預算表'])
    expect(sections[1].group).toBe('navigate')
    expect(sections[1].items.map(i => i.title)).toEqual(['前往總覽', '前往工作台', '前往行事曆'])
  })

  it('merges notes and commands under one query, best section first', () => {
    const sections = buildPaletteSections(items, '預算')
    expect(sections.map(s => s.kind).sort()).toEqual(['note', 'plugin'])
    // 同樣是開頭相符，標題較短的筆記「預算表」分數稍高，所以筆記區塊排前面
    expect(sections[0].kind).toBe('note')
    const notes = sections.find(s => s.kind === 'note')!
    expect(notes.items.map(i => i.title)).toEqual(['預算表', '預算草稿'])
  })

  it('ranks boosted commands first among equal matches', () => {
    const create = [cmd('canvas', '新增畫布'), cmd('pane', '新增窗格'), cmd('note', '新增筆記', { boost: 2 })]
    expect(buildPaletteSections(create, '新增')[0].items.map(i => i.id)).toEqual(['note', 'canvas', 'pane'])
  })

  it('breaks note ties by newest first', () => {
    const tied = [note('a/same.md', 1), note('b/same.md', 9)]
    const [section] = buildPaletteSections(tied, 'same')
    expect(section.items.map(i => i.id)).toEqual(['note:b/same.md', 'note:a/same.md'])
  })

  it('caps each section and drops sections with no hit', () => {
    const many = Array.from({ length: 20 }, (_, i) => note(`n/${i}-memo.md`, i))
    const sections = buildPaletteSections([...many, cmd('c', '無關')], 'memo', { limits: { note: 3 } })
    expect(sections).toHaveLength(1)
    expect(sections[0].items).toHaveLength(3)
  })

  it('lists the three most recently edited canvases after the recent notes for an empty query (ALMNC-93)', () => {
    const canvas = (id: string, title: string, mtime: number): PaletteItem => ({ id: `canvas:${id}`, kind: 'canvas', title: `開啟畫布：${title}`, mtime })
    const canvases = [canvas('a', '甲', 1), canvas('b', '乙', 4), canvas('c', '丙', 3), canvas('d', '丁', 2)]
    const sections = buildPaletteSections([...items, ...canvases], '')
    expect(sections.map(s => s.kind)).toEqual(['note', 'canvas'])
    expect(sections[1].items.map(i => i.id)).toEqual(['canvas:b', 'canvas:c', 'canvas:d'])
    expect(buildPaletteSections(canvases, '甲')[0].items.map(i => i.id)).toEqual(['canvas:a'])
  })

  it('returns nothing when nothing matches', () => {
    expect(buildPaletteSections(items, 'zzzz-no-match')).toEqual([])
  })
})

describe('paletteFolderLabel', () => {
  it('shows the journal name for notes in the daily-notes folder', () => {
    expect(paletteFolderLabel('20 Journal/21 Daily', { dailyFolder: '20 Journal/21 Daily', journal: '日誌' })).toBe('日誌')
    expect(paletteFolderLabel('20 Journal/21 Daily/2026', { dailyFolder: '20 Journal/21 Daily', journal: '日誌' })).toBe('日誌')
  })

  it('shows the last folder without a sorting-number prefix', () => {
    expect(paletteFolderLabel('10 Projects/12 京都旅行', { dailyFolder: 'daily', journal: '日誌' })).toBe('京都旅行')
    expect(paletteFolderLabel('想法', { dailyFolder: '', journal: '日誌' })).toBe('想法')
    expect(paletteFolderLabel('2026', { dailyFolder: '', journal: '日誌' })).toBe('2026')
    expect(paletteFolderLabel('', { dailyFolder: '', journal: '日誌' })).toBe('')
  })
})

describe('noteTitleParts', () => {
  it('splits folder and strips the extension', () => {
    expect(noteTitleParts('a/b/c.md')).toEqual({ title: 'c', folder: 'a/b' })
    expect(noteTitleParts('root.md')).toEqual({ title: 'root', folder: '' })
    expect(noteTitleParts('.hidden')).toEqual({ title: '.hidden', folder: '' })
  })
})

// Fork（almanac ALMNC-122.7）：待審提案分組、「>」只列指令、交給夥伴、行內摘要
describe('palette proposals, command mode and hand-off (ALMNC-122.7)', () => {
  const proposal = (key: string, title: string, at: number, extra: Partial<PaletteItem> = {}): PaletteItem => ({ id: `proposal:${key}`, kind: 'proposal', title, mtime: at, ...extra })
  const items = [
    cmd('c1', '開啟設定'),
    cmd('c2', '新增筆記', { keywords: ['預算'] }),
    plugin('p1', '預算匯出'),
    proposal('a', '預算複盤', 5, { detail: 'Mia 建議新增一篇知識筆記' }),
    proposal('b', '旅行清單', 9),
    note('專案/預算表.md', 100),
  ]

  it('lists matching proposals in their own group only when there is a query', () => {
    expect(buildPaletteSections(items, '').map(s => s.kind)).not.toContain('proposal')
    const sections = buildPaletteSections(items, '預算')
    const group = sections.find(s => s.kind === 'proposal')
    expect(group?.items.map(i => i.id)).toEqual(['proposal:a'])
  })

  it('matches proposals by their summary keywords too', () => {
    const withKeywords = [proposal('k', '旅行清單', 1, { keywords: ['京都'] })]
    expect(buildPaletteSections(withKeywords, '京都')[0].items.map(i => i.id)).toEqual(['proposal:k'])
  })

  it('parses the > prefix as commands only', () => {
    expect(parsePaletteQuery('  > 設定 ')).toEqual({ mode: 'commands', text: '設定' })
    expect(parsePaletteQuery('預算')).toEqual({ mode: 'all', text: '預算' })
    expect(parsePaletteQuery('a > b')).toEqual({ mode: 'all', text: 'a > b' })
  })

  it('lists only commands and plugin commands after >', () => {
    const kinds = buildPaletteSections(items, '>預算').map(s => s.kind)
    expect(kinds.sort()).toEqual(['command', 'plugin'])
    const all = buildPaletteSections(items, '>')
    expect(all.map(s => s.kind)).toEqual(['command', 'plugin'])
    expect(all[0].items).toHaveLength(2)
  })

  it('lists every command after a bare > instead of the first three', () => {
    const many = Array.from({ length: 12 }, (_, i) => cmd(`c${i}`, `指令 ${i}`, { homeRank: i }))
    expect(buildPaletteSections(many, '')[0].items).toHaveLength(3)
    expect(buildPaletteSections(many, '>')[0].items).toHaveLength(12)
  })

  // Fork（almanac 命令面板評審）：「>」模式照分類分組，順序固定（前往、新增、AI、檢視、工具），外掛最後
  it('groups commands by category after >, plugins last', () => {
    const grouped = [
      cmd('t', '開啟設定', { group: 'tools' }),
      cmd('n', '前往日誌', { group: 'navigate' }),
      plugin('p', '外掛指令'),
      cmd('v', '切換左側欄', { group: 'view' }),
      cmd('c', '新增筆記', { group: 'create' }),
    ]
    const sections = buildPaletteSections(grouped, '>')
    expect(sections.map(s => s.group ?? s.kind)).toEqual(['navigate', 'create', 'view', 'tools', 'plugin'])
    expect(buildPaletteSections(grouped, '>切換').map(s => s.group)).toEqual(['view'])
  })

  it('puts the home pages first, in ⌘1–7 order, inside the 前往 group after a bare >', () => {
    const nav = [
      cmd('collect', '前往資料源', { group: 'navigate' }),
      cmd('work', '前往工作台', { group: 'navigate', homeRank: 1 }),
      cmd('home', '前往總覽', { group: 'navigate', homeRank: 0 }),
    ]
    expect(buildPaletteSections(nav, '>')[0].items.map(i => i.id)).toEqual(['home', 'work', 'collect'])
  })

  it('offers the hand-off row only for a non-command query', () => {
    expect(handOffText('  幫我整理京都行程 ')).toBe('幫我整理京都行程')
    expect(handOffText('   ')).toBeNull()
    expect(handOffText('> 設定')).toBeNull()
  })

  it('does not offer the hand-off row for a single Latin token (likely a typo or a name), but does for words and sentences', () => {
    expect(canHandOff('zzqqxx')).toBe(false)
    expect(canHandOff('budget2026')).toBe(false)
    expect(canHandOff('週報')).toBe(true)
    expect(canHandOff('weekly review')).toBe(true)
    expect(canHandOff('幫我整理京都行程')).toBe(true)
  })

  it('treats sentences and requests as something to hand off, single words as a search', () => {
    expect(looksLikeRequest('幫我整理這週的閱讀')).toBe(true)
    expect(looksLikeRequest('整理京都')).toBe(true)
    expect(looksLikeRequest('查週報')).toBe(true)
    expect(looksLikeRequest('summarize last week')).toBe(true)
    expect(looksLikeRequest('明年三月去京都的行程表')).toBe(true)
    expect(looksLikeRequest('週報')).toBe(false)
    expect(looksLikeRequest('不存在的詞')).toBe(false)
    expect(looksLikeRequest('roadmap')).toBe(false)
  })

  it('keeps the remembered partner and falls back to the first one', () => {
    const partners = [{ id: 'mia' }, { id: 'leo' }, { id: 'nora' }]
    expect(pickPartner(partners, 'leo')?.id).toBe('leo')
    expect(pickPartner(partners, 'gone')?.id).toBe('mia')
    expect(pickPartner(partners, null)?.id).toBe('mia')
    expect(pickPartner([], 'leo')).toBeNull()
  })

  it('cycles partners in both directions and wraps around', () => {
    const partners = [{ id: 'mia' }, { id: 'leo' }, { id: 'nora' }]
    expect(cyclePartner(partners, 'mia', 1)).toBe('leo')
    expect(cyclePartner(partners, 'nora', 1)).toBe('mia')
    expect(cyclePartner(partners, 'mia', -1)).toBe('nora')
    expect(cyclePartner(partners, 'gone', 1)).toBe('leo')
    expect(cyclePartner([], 'mia', 1)).toBeNull()
  })

  it('takes the first lines of a note without frontmatter, blanks or the title heading', () => {
    const content = '---\ntags: [a]\n---\n\n# 預算表\n\n- [ ] 第一項\n> 引言\n## 小節\n第四行'
    expect(notePreviewLines(content, '預算表')).toEqual(['第一項', '引言', '小節'])
    expect(notePreviewLines('# 別的標題\n內文', '預算表', 5)).toEqual(['別的標題', '內文'])
    expect(notePreviewLines('', '空')).toEqual([])
    const long = 'あ'.repeat(130)
    expect(notePreviewLines(long, 'x')[0]).toHaveLength(121)
  })

  // Fork（almanac 命令面板評審）：列內預覽不露 Markdown 原文
  it('strips inline Markdown from preview lines', () => {
    expect(notePreviewLines('- **小習慣**累積 [[筆記/a|甲]] [乙](https://x) `丙` ~~丁~~', 'x')).toEqual(['小習慣累積 甲 乙 丙 丁'])
  })
})
