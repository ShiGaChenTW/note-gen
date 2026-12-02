// Fork（almanac ALMNC-119.4）：待辦事項頁的資料組裝——分組順序、邊界日期、搜尋、顯示已完成、未完成數＝側欄徽章。
import { describe, expect, it } from 'vitest'
import { collectTasks } from '@/lib/vault-index/index-core'
import { indexNote } from '@/lib/vault-index/index-note'
import { buildTodoList, TODO_DONE_LIMIT, type TodoGroupId } from './todos'

// 2026-12-02 週三 10:00
const NOW = new Date(2026, 11, 2, 10, 0)

function tasksOf(lines: string[], path = 'Daily/2026-12-02.md') {
  return collectTasks([indexNote(path, lines.join('\n'), 1)])
}

const MIXED = tasksOf([
  '- [ ] 沒日期的事',
  '- [ ] 下個月的事 📅 2026-12-20',
  '- [ ] 七天內最後一天 📅 2026-12-09',
  '- [ ] 七天後一天 📅 2026-12-10',
  '- [ ] 明天的事 📅 2026-12-03',
  '- [ ] 今天晚點 📅 2026-12-02 ⏰ 15:00',
  '- [ ] 今天早上 📅 2026-12-02 ⏰ 09:00',
  '- [ ] 昨天的事 📅 2026-12-01',
  '- [ ] 上週的事 📅 2026-11-25',
  '- [x] 今天做完 📅 2026-12-02 ✅ 2026-12-02',
  '- [x] 上週做完 📅 2026-11-25 ✅ 2026-11-26',
])

const ids = (list: ReturnType<typeof buildTodoList>) => list.groups.map(group => group.id)
const titles = (list: ReturnType<typeof buildTodoList>, id: TodoGroupId) => list.groups.find(group => group.id === id)?.items.map(item => item.title)

describe('buildTodoList', () => {
  it('依序分成逾期、今天、7 天內、之後、沒有日期；預設不含已完成', () => {
    const list = buildTodoList(MIXED, NOW)
    expect(ids(list)).toEqual(['overdue', 'today', 'week', 'later', 'none'])
    expect(titles(list, 'overdue')).toEqual(['上週的事', '昨天的事'])
    expect(titles(list, 'today')).toEqual(['今天早上', '今天晚點'])
    expect(titles(list, 'week')).toEqual(['明天的事', '七天內最後一天'])
    expect(titles(list, 'later')).toEqual(['七天後一天', '下個月的事'])
    expect(titles(list, 'none')).toEqual(['沒日期的事'])
  })

  it('每列的附註：逾期天數、今天的時間、之後的日期、沒日期', () => {
    const list = buildTodoList(MIXED, NOW)
    const meta = (id: TodoGroupId) => list.groups.find(group => group.id === id)!.items.map(item => item.meta)
    expect(meta('overdue')).toEqual([{ kind: 'overdue', days: 7 }, { kind: 'overdue', days: 1 }])
    expect(meta('today')).toEqual([{ kind: 'time', time: '09:00' }, { kind: 'time', time: '15:00' }])
    expect(meta('week')[0]).toEqual({ kind: 'date', date: '2026-12-03', time: '' })
    expect(meta('none')).toEqual([{ kind: 'none' }])
  })

  it('未完成數是全部未完成任務（含沒日期與之後的），和側欄徽章同一算法', () => {
    const list = buildTodoList(MIXED, NOW)
    expect(list.openCount).toBe(MIXED.filter(task => !task.done).length)
    expect(list.openCount).toBe(9)
    expect(list.overdueCount).toBe(2)
    expect(list.shown).toBe(9)
    // 顯示已完成、搜尋都不改未完成數
    expect(buildTodoList(MIXED, NOW, { showDone: true }).openCount).toBe(9)
    expect(buildTodoList(MIXED, NOW, { query: '今天' }).openCount).toBe(9)
  })

  it('顯示已完成時多一組「已完成」放最後，最近完成的在前', () => {
    const list = buildTodoList(MIXED, NOW, { showDone: true })
    expect(ids(list).at(-1)).toBe('done')
    expect(titles(list, 'done')).toEqual(['今天做完', '上週做完'])
    expect(list.groups.find(group => group.id === 'done')!.items.every(item => item.done)).toBe(true)
    expect(list.shown).toBe(11)
  })

  it('已完成最多列 TODO_DONE_LIMIT 筆，其餘計入 hidden', () => {
    const many = tasksOf(Array.from({ length: TODO_DONE_LIMIT + 5 }, (_, i) => `- [x] 舊任務 ${i} ✅ 2026-11-01`))
    const group = buildTodoList(many, NOW, { showDone: true }).groups.find(entry => entry.id === 'done')!
    expect(group.items).toHaveLength(TODO_DONE_LIMIT)
    expect(group.hidden).toBe(5)
  })

  it('搜尋比對任務標題與所在筆記名稱，不分大小寫，只影響列出的內容', () => {
    const tasks = [
      ...tasksOf(['- [ ] Draft Budget 📅 2026-12-02', '- [ ] 買咖啡'], 'Daily/2026-12-02.md'),
      ...tasksOf(['- [ ] 回覆廠商 📅 2026-12-05'], 'Projects/報價單改版.md'),
    ]
    expect(titles(buildTodoList(tasks, NOW, { query: 'budget' }), 'today')).toEqual(['Draft Budget'])
    const bySource = buildTodoList(tasks, NOW, { query: '報價單' })
    expect(bySource.groups.flatMap(group => group.items.map(item => item.title))).toEqual(['回覆廠商'])
    expect(bySource.openCount).toBe(3)
    expect(buildTodoList(tasks, NOW, { query: '找不到' }).groups).toEqual([])
  })

  it('沒有任務時沒有任何組', () => {
    const list = buildTodoList([], NOW, { showDone: true })
    expect(list).toEqual({ groups: [], openCount: 0, overdueCount: 0, shown: 0 })
  })
})
