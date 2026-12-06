// Fork（almanac ALMNC-111.4）：日誌頁焦點面板的寫入——唯一要務／MIT、晨間與復盤標記都寫進今天的日誌（沒有就先照範本建立）。
import { beforeEach, describe, expect, it, vi } from 'vitest'

const io = vi.hoisted(() => ({ content: '' as string | null, commit: vi.fn(), ensure: vi.fn() }))
vi.mock('@/lib/daily/note-io', () => ({ readNote: async () => io.content }))
vi.mock('@/lib/daily/coordinated-write', () => ({
  commitNoteWrites: io.commit,
  revertNoteWrites: vi.fn(),
  NoteWriteConflict: class NoteWriteConflict extends Error { path = '' },
}))
vi.mock('@/lib/daily/open-daily-note', () => ({ ensureDailyNote: io.ensure }))
vi.mock('@/stores/daily-settings', () => ({ default: { getState: () => ({}) } }))

const { setTodayFocus, stampToday } = await import('./today-actions')

const TODAY = new Date(2026, 11, 6, 9, 0)
const PATH = '20 Journal/21 Daily/20261206.md'

beforeEach(() => {
  io.commit.mockReset()
  io.commit.mockImplementation(async (writes: Array<{ path: string, before: string, after: string }>) => writes)
  io.ensure.mockReset()
  io.ensure.mockResolvedValue({ path: PATH, created: false })
})

describe('setTodayFocus', () => {
  it('把唯一要務寫進今天的日誌，帶 rebase 讓編輯器開著時也套得上', async () => {
    io.content = '### 唯一要務\n- [ ] 舊的\n'
    const record = await setTodayFocus({ kind: 'oneThing' }, '新的', TODAY)
    expect(io.ensure).toHaveBeenCalledWith(TODAY)
    expect(record.writes).toMatchObject([{ path: PATH, before: '### 唯一要務\n- [ ] 舊的\n', after: '### 唯一要務\n- [ ] 新的\n' }])
    const [[writes]] = io.commit.mock.calls
    expect(writes[0].rebase('### 唯一要務\n- [ ] 別處改過\n\n補一行\n')).toBe('### 唯一要務\n- [ ] 新的\n\n補一行\n')
  })

  it('今天的日誌還沒建立時先照範本建立再寫', async () => {
    io.ensure.mockResolvedValue({ path: PATH, created: true })
    io.content = '# 20261206\n\n### 三件 MIT\n- \n'
    const record = await setTodayFocus({ kind: 'mit', index: 0 }, '寫測試', TODAY)
    expect(record.writes[0].after).toBe('# 20261206\n\n### 三件 MIT\n- [ ] 寫測試\n')
  })

  it('文字沒變就不寫', async () => {
    io.content = '### 三件 MIT\n- [ ] 寫測試\n'
    expect(await setTodayFocus({ kind: 'mit', index: 0 }, '寫測試', TODAY)).toEqual({ writes: [] })
    expect(io.commit).not.toHaveBeenCalled()
  })
})

describe('stampToday', () => {
  it('晨間在今天的日誌結尾寫 morning:: done，已打過就不再寫', async () => {
    io.content = '# 20261206\n'
    const record = await stampToday('morning', TODAY)
    expect(record.writes[0].after).toBe('# 20261206\nmorning:: done\n')
    io.content = record.writes[0].after
    expect(await stampToday('morning', TODAY)).toEqual({ writes: [] })
  })

  it('復盤寫 reviewed:: done', async () => {
    io.content = '# 20261206\nmorning:: done\n'
    const record = await stampToday('review', TODAY)
    expect(record.writes[0].after).toBe('# 20261206\nmorning:: done\nreviewed:: done\n')
  })
})
