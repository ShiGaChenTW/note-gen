// Fork（almanac ALMNC-113.1）：總覽的純函式——招呼語時段、說明句省略規則、行程區、任務分組上限、停滯判斷。
import { createTranslator } from 'next-intl'
import { describe, expect, it } from 'vitest'
import en from '../../../messages/en.json'
import zhTW from '../../../messages/zh-TW.json'
import type { CalendarEvent } from '@/lib/today/today-model'
import { collectTasks } from '@/lib/vault-index/index-core'
import { indexNote } from '@/lib/vault-index/index-note'
import {
  buildOverviewSchedule,
  buildOverviewTasks,
  formatGreeting,
  formatOverviewSummary,
  greetingPeriod,
  projectHealth,
  summaryInput,
  type ProjectNoteLike,
  type Translate,
} from './overview'

const tZh = createTranslator({ locale: 'zh-TW', messages: zhTW, namespace: 'todayV3' }) as unknown as Translate
const tEn = createTranslator({ locale: 'en', messages: en, namespace: 'todayV3' }) as unknown as Translate

// 2026-12-01 週二 14:20
const NOW = new Date(2026, 11, 1, 14, 20)
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime()
const hour = (h: number, m = 0) => new Date(2026, 11, 1, h, m)

describe('招呼語', () => {
  it.each([
    [4, 59, 'evening'], [5, 0, 'morning'], [10, 59, 'morning'], [11, 0, 'afternoon'],
    [17, 59, 'afternoon'], [18, 0, 'evening'], [23, 30, 'evening'], [0, 10, 'evening'],
  ] as const)('%i:%i 是 %s（5–11 早安、11–18 午安、18 之後晚安）', (h, m, period) => {
    expect(greetingPeriod(hour(h, m))).toBe(period)
  })

  it('接設定裡的使用者名稱；沒設定只寫招呼語', () => {
    expect(formatGreeting(tZh, hour(9), 'Scott')).toBe('早安，Scott')
    expect(formatGreeting(tZh, hour(14), 'Scott')).toBe('午安，Scott')
    expect(formatGreeting(tZh, hour(20), 'Scott')).toBe('晚安，Scott')
    expect(formatGreeting(tZh, hour(14), '')).toBe('午安')
    expect(formatGreeting(tZh, hour(14), '  ')).toBe('午安')
    expect(formatGreeting(tZh, hour(14), null)).toBe('午安')
    expect(formatGreeting(tEn, hour(9), 'Scott')).toBe('Good morning, Scott')
  })
})

describe('說明句', () => {
  const next = { time: '15:00', title: '交 Q4 預算表初稿' }

  it('四個片段都有時照固定句型組成', () => {
    expect(formatOverviewSummary(tZh, { remaining: 2, next, open: 6, overdue: 1 }))
      .toBe('今天還有 2 個行程，下一個是 15:00 交 Q4 預算表初稿；待辦 6 件，其中 1 件已經逾期。')
    expect(formatOverviewSummary(tEn, { remaining: 2, next, open: 6, overdue: 1 }))
      .toBe('2 events left today, next is 交 Q4 預算表初稿 at 15:00; 6 to-dos, 1 overdue.')
  })

  it('數字為 0 的片段省略', () => {
    expect(formatOverviewSummary(tZh, { remaining: 0, next: null, open: 6, overdue: 1 })).toBe('待辦 6 件，其中 1 件已經逾期。')
    expect(formatOverviewSummary(tZh, { remaining: 2, next, open: 6, overdue: 0 })).toBe('今天還有 2 個行程，下一個是 15:00 交 Q4 預算表初稿；待辦 6 件。')
    expect(formatOverviewSummary(tZh, { remaining: 2, next, open: 0, overdue: 0 })).toBe('今天還有 2 個行程，下一個是 15:00 交 Q4 預算表初稿。')
    // 只剩進行中的行程、沒有下一個：不寫「下一個是」
    expect(formatOverviewSummary(tZh, { remaining: 1, next: null, open: 0, overdue: 0 })).toBe('今天還有 1 個行程。')
  })

  it('全部為 0 時寫「今天沒有行程，也沒有待辦。」', () => {
    expect(formatOverviewSummary(tZh, { remaining: 0, next: null, open: 0, overdue: 0 })).toBe('今天沒有行程，也沒有待辦。')
  })

  it('從行程區與任務組出說明句的數字', () => {
    const tasks = collectTasks([indexNote('Daily/2026-12-01.md', [
      '- [ ] 交 Q4 預算表初稿 📅 2026-12-01 ⏰ 15:00',
      '- [ ] 回覆合約修改 📅 2026-11-28',
      '- [ ] 準備週報素材 📅 2026-12-03',
    ].join('\n'), 1)])
    const schedule = buildOverviewSchedule({ now: NOW, dailyNote: null, tasks, events: [] })
    expect(summaryInput(schedule, buildOverviewTasks(tasks, NOW))).toEqual({ remaining: 1, next: { time: '15:00', title: '交 Q4 預算表初稿' }, open: 3, overdue: 1 })
  })
})

describe('行程區', () => {
  const event = (id: string, title: string, start: number, end: number, allDay = false): CalendarEvent => ({ id, title, start, end, allDay, calendar: 'Work' })
  const tasks = collectTasks([indexNote('Daily/2026-12-01.md', [
    '- [ ] 交 Q4 預算表初稿 📅 2026-12-01 ⏰ 15:00',
    '- [ ] 上午的事 📅 2026-12-01 ⏰ 09:00',
    '- [ ] 後天的事 📅 2026-12-03 ⏰ 10:00',
  ].join('\n'), 1)])
  const events = [
    event('a', '規格討論', at(1, 11), at(1, 12)),
    event('b', '進行中的會', at(1, 14), at(1, 15)),
    event('c', '設計組週會', at(2, 9, 30), at(2, 10, 30)),
    event('d', '更後面的會', at(5, 9), at(5, 10)),
    event('e', '假日', at(1, 0), at(2, 0), true),
  ]

  it('列今天剩下的行程，加上接下來最近 2 個（可在明天以後）；現在線在第一個還沒開始的前面', () => {
    const view = buildOverviewSchedule({
      now: NOW, dailyNote: null, tasks, events,
      proposals: [{ key: 'collect:x:y', title: '整理 Q4 欄位', time: '15:30' }, { key: 'collect:x:z', title: '早上的提案', time: '08:00' }],
    })
    expect(view.rows.map(row => [row.kind, row.title, row.dayOffset])).toEqual([
      ['allDay', '假日', 0],
      ['calendar', '進行中的會', 0],
      ['task', '交 Q4 預算表初稿', 0],
      ['proposal', '整理 Q4 欄位', 0],
      ['calendar', '設計組週會', 1],
      ['task', '後天的事', 2],
    ])
    expect(view.nowIndex).toBe(2)
    expect(view.remainingToday).toBe(2) // 不含全天與提案
    expect(view.next?.title).toBe('交 Q4 預算表初稿')
  })

  it('今天沒有剩下的行程時，現在線在接下來的行程前面', () => {
    const view = buildOverviewSchedule({ now: new Date(2026, 11, 1, 22), dailyNote: null, tasks: [], events })
    expect(view.rows.map(row => row.title)).toEqual(['假日', '設計組週會', '更後面的會'])
    expect(view.nowIndex).toBe(1)
    expect(view.remainingToday).toBe(0)
    expect(view.next).toBeNull()
  })
})

describe('任務分組', () => {
  const lines = (prefix: string, due: string, count: number) => Array.from({ length: count }, (_, i) => `- [ ] ${prefix}${i + 1} 📅 ${due}`)

  it('分逾期、今天、7 天內三組，每組最多 5 筆，其餘算進「還有 N 件」', () => {
    const tasks = collectTasks([indexNote('Tasks.md', [
      ...lines('逾期', '2026-11-28', 7),
      ...lines('今天', '2026-12-01', 2),
      '- [x] 已完成 📅 2026-12-01 ✅ 2026-12-01',
      ...lines('本週', '2026-12-08', 6),
      '- [ ] 太遠 📅 2026-12-09',
      '- [ ] 沒日期',
    ].join('\n'), 1)])
    const view = buildOverviewTasks(tasks, NOW)
    expect(view.groups.map(group => [group.id, group.items.length, group.hidden])).toEqual([
      ['overdue', 5, 2],
      ['today', 3, 0],
      ['week', 5, 1],
    ])
    expect(view.hidden).toBe(3)
    expect(view.groups[1].items.map(item => [item.title, item.done])).toEqual([['今天1', false], ['今天2', false], ['已完成', true]])
    expect(view.groups[0].items[0].meta).toEqual({ kind: 'overdue', days: 3 })
    expect(view.groups[2].items[0].meta).toEqual({ kind: 'date', date: '2026-12-08' })
    // 今天 已完成 / 總數（逾期＋今天未完成＋今天完成）
    expect([view.doneToday, view.todayTotal]).toEqual([1, 10])
    expect([view.openCount, view.overdueCount]).toEqual([15, 7])
  })

  it('空的組不列出', () => {
    const tasks = collectTasks([indexNote('Tasks.md', '- [ ] 只有本週 📅 2026-12-02', 1)])
    expect(buildOverviewTasks(tasks, NOW).groups.map(group => group.id)).toEqual(['week'])
  })
})

describe('停滯判斷', () => {
  const DAY = 86_400_000
  const project = (name: string, mtime: number, extra: Record<string, unknown> = {}): ProjectNoteLike => ({
    path: `Projects/${name}.md`, mtime, frontmatter: { type: 'project', ...extra }, tasks: [],
  })
  const taskNote = (path: string, mtime: number, raw: string): ProjectNoteLike => ({ path, mtime, frontmatter: null, tasks: [{ raw }] })
  const now = NOW.getTime()

  it('7 天內專案筆記與掛該專案標籤的任務都沒修改，算停滯', () => {
    const health = projectHealth([
      project('報價單改版', now - 10 * DAY),
      project('Q4 預算', now - 10 * DAY),
      taskNote('Daily/2026-11-30.md', now - DAY, '- [ ] 對數字 #Q4-預算'),
      project('首頁設計', now - 2 * DAY),
    ], NOW)
    expect(health).toEqual({ active: 3, stale: 1, staleNames: ['報價單改版'] })
  })

  it('標籤任務也超過 7 天沒修改就算停滯；剛好 7 天內不算', () => {
    const health = projectHealth([
      project('A', now - 10 * DAY),
      taskNote('Old.md', now - 8 * DAY, '- [ ] 舊任務 #A'),
      project('B', now - 7 * DAY + 60_000),
    ], NOW)
    expect(health.staleNames).toEqual(['A'])
  })

  it('封存、暫停、完成、放棄的專案與非專案筆記不算進行中；frontmatter title 優先於檔名', () => {
    const health = projectHealth([
      project('封存', now - 30 * DAY, { status: 'archived' }),
      project('暫停', now - 30 * DAY, { status: 'paused' }),
      project('完成', now - 30 * DAY, { status: 'done' }),
      project('放棄', now - 30 * DAY, { status: 'dropped' }),
      { path: 'Notes/知識.md', mtime: now - 30 * DAY, frontmatter: { type: 'knowledge' }, tasks: [] },
      project('檔名', now - 30 * DAY, { title: '真正的名稱' }),
    ], NOW)
    expect(health).toEqual({ active: 1, stale: 1, staleNames: ['真正的名稱'] })
  })

  it('修改時間取不到（0）不算停滯', () => {
    expect(projectHealth([project('不知道', 0)], NOW).stale).toBe(0)
  })
})
