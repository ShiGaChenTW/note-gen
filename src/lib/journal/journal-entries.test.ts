import { describe, expect, it } from 'vitest'
import type { IndexedNote, IndexedTask } from '@/lib/vault-index/index-note'
import { buildJournalEntries, journalPreview, relativeDay } from './journal-entries'

const FOLDER = '20 Journal/21 Daily'
const PATTERN = 'YYYYMMDD'

function task(title: string, done = false): IndexedTask {
  return { line: 0, done, title, due: '', time: '', priority: 'none' as IndexedTask['priority'], recurrence: '', raw: '' }
}

function note(path: string, extra: Partial<IndexedNote> = {}): IndexedNote {
  return { path, mtime: 0, frontmatter: null, tasks: [], links: [], aliases: [], tags: [], headings: [], blockIds: [], ...extra }
}

describe('buildJournalEntries', () => {
  it('只挑日誌資料夾裡符合檔名格式的筆記，新→舊排列', () => {
    const entries = buildJournalEntries([
      note(`${FOLDER}/20261128.md`),
      note(`${FOLDER}/20261130.md`),
      note('30 筆記/20261129.md'),
      note(`${FOLDER}/週會.md`),
      note(`${FOLDER}/20261129.md`),
    ], FOLDER, PATTERN)
    expect(entries.map(entry => entry.key)).toEqual(['2026-11-30', '2026-11-29', '2026-11-28'])
    expect(entries[0].path).toBe(`${FOLDER}/20261130.md`)
    expect(entries[0].date).toEqual(new Date(2026, 10, 30))
  })

  it('跟著設定的資料夾與格式走', () => {
    const entries = buildJournalEntries([note('Daily/2026/2026-11-30.md'), note(`${FOLDER}/20261130.md`)], 'Daily', 'YYYY/YYYY-MM-DD')
    expect(entries.map(entry => entry.path)).toEqual(['Daily/2026/2026-11-30.md'])
  })

  it('算出待辦完成數', () => {
    const [entry] = buildJournalEntries([note(`${FOLDER}/20261130.md`, { tasks: [task('甲', true), task('乙'), task('丙')] })], FOLDER, PATTERN)
    expect(entry.tasksDone).toBe(1)
    expect(entry.tasksTotal).toBe(3)
  })
})

describe('journalPreview', () => {
  it('有 summary 就用 summary', () => {
    expect(journalPreview(note('x', { frontmatter: { summary: ' 整理 UAT 總表 ' }, tasks: [task('甲')] }), '2026-11-30')).toBe('整理 UAT 總表')
  })

  it('沒有 summary 時串起前三個待辦與小標題，略過和日期同名的標題', () => {
    const preview = journalPreview(note('x', {
      tasks: [task('回覆 V3 同步')],
      headings: [
        { level: 1, text: '2026-11-30', line: 0 },
        { level: 2, text: '紀錄', line: 3 },
        { level: 2, text: '想法', line: 5 },
        { level: 2, text: '雜項', line: 7 },
      ],
    }), '2026-11-30')
    expect(preview).toBe('回覆 V3 同步；紀錄；想法')
  })

  it('什麼都沒有時是空字串', () => {
    expect(journalPreview(note('x', { headings: [{ level: 1, text: '20261130', line: 0 }] }), '2026-11-30')).toBe('')
  })
})

describe('relativeDay', () => {
  const now = new Date(2026, 11, 1, 10, 0)
  it('今天、昨天（跨月）', () => {
    expect(relativeDay(new Date(2026, 11, 1), now)).toBe('today')
    expect(relativeDay(new Date(2026, 10, 30), now)).toBe('yesterday')
    expect(relativeDay(new Date(2026, 10, 29), now)).toBeNull()
  })
})
