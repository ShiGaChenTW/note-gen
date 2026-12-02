// Fork（almanac ALMNC-119.4）：待辦事項頁改日期——只改 📅，⏰ 時間與其他欄位照舊；沒日期的任務加上 📅；行已被改過就不寫。
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { collectTasks } from '@/lib/vault-index/index-core'
import { indexNote } from '@/lib/vault-index/index-note'

const io = vi.hoisted(() => ({ content: '', commit: vi.fn() }))
vi.mock('@/lib/daily/note-io', () => ({ readNote: async () => io.content }))
vi.mock('@/lib/daily/coordinated-write', () => ({
  commitNoteWrites: io.commit,
  revertNoteWrites: vi.fn(),
  NoteWriteConflict: class NoteWriteConflict extends Error { path = '' },
}))
vi.mock('@/lib/daily/open-daily-note', () => ({ ensureDailyNote: vi.fn() }))
vi.mock('@/stores/daily-settings', () => ({ default: { getState: () => ({}) } }))

const { rescheduleTask, StaleTaskError } = await import('./today-actions')

function taskAt(content: string, line: number) {
  io.content = content
  return collectTasks([indexNote('Daily/2026-12-02.md', content, 1)]).find(task => task.line === line)!
}

beforeEach(() => {
  io.commit.mockReset()
  io.commit.mockImplementation(async (writes: Array<{ path: string, before: string, after: string }>) => writes)
})

describe('rescheduleTask', () => {
  it('取代 📅 日期，保留 ⏰ 時間與標籤', async () => {
    const task = taskAt('# 日誌\n- [ ] 寫週報 #週報 📅 2026-12-02 ⏰ 14:00\n', 1)
    const record = await rescheduleTask(task, '2026-12-05')
    expect(record.writes[0].after).toBe('# 日誌\n- [ ] 寫週報 #週報 📅 2026-12-05 ⏰ 14:00\n')
    expect(record.writes[0].before).toBe('# 日誌\n- [ ] 寫週報 #週報 📅 2026-12-02 ⏰ 14:00\n')
  })

  it('沒有日期的任務在行尾加上 📅', async () => {
    const task = taskAt('- [ ] 整理發票\n', 0)
    const record = await rescheduleTask(task, '2026-12-03')
    expect(record.writes[0].after).toBe('- [ ] 整理發票 📅 2026-12-03\n')
  })

  it('dataview 的 due:: 欄位也就地取代', async () => {
    const task = taskAt('- [ ] 回信 due:: 2026-12-01\n', 0)
    const record = await rescheduleTask(task, '2026-12-07')
    expect(record.writes[0].after).toBe('- [ ] 回信 due:: 2026-12-07\n')
  })

  it('日期沒變就不寫', async () => {
    const task = taskAt('- [ ] 回信 📅 2026-12-01\n', 0)
    expect(await rescheduleTask(task, '2026-12-01')).toEqual({ writes: [] })
    expect(io.commit).not.toHaveBeenCalled()
  })

  it('那一行在檔案裡已被改過時丟 StaleTaskError，不寫任何內容', async () => {
    const task = taskAt('- [ ] 回信 📅 2026-12-01\n', 0)
    io.content = '- [ ] 回信（改過了） 📅 2026-12-01\n'
    await expect(rescheduleTask(task, '2026-12-09')).rejects.toBeInstanceOf(StaleTaskError)
    expect(io.commit).not.toHaveBeenCalled()
  })
})
