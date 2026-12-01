import { describe, expect, it, vi } from 'vitest'

vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: vi.fn(async () => {}) }))
vi.mock('@/lib/calendar/calendar', () => ({ loadCalendarEvents: vi.fn(), requestCalendarAccess: vi.fn() }))

const { CalendarAccessRequired, SlotUnavailable } = await import('./apply')
const { CALENDAR_PRIVACY_URL, grantCalendarAccess, slotErrorToast } = await import('./slot-error')

const t = (key: string) => `t:${key}`

describe('slotErrorToast（ALMNC-116）', () => {
  it('行事曆未授權：說明是權限問題，附「開啟行事曆權限」動作', () => {
    const grant = vi.fn()
    const notice = slotErrorToast(new CalendarAccessRequired('denied'), t, grant)
    expect(notice?.message).toBe('t:calendarAccessRequired')
    expect(notice?.action?.label).toBe('t:openCalendarAccess')
    notice?.action?.onClick()
    expect(grant).toHaveBeenCalledOnce()
  })

  it('時段不可用或任務已變更：維持原本提示，沒有動作', () => {
    expect(slotErrorToast(new SlotUnavailable(), t)).toEqual({ message: 't:slotUnavailable' })
  })

  it('CalendarAccessRequired 仍是 SlotUnavailable，舊的 catch 不會漏接', () => {
    expect(new CalendarAccessRequired('notDetermined')).toBeInstanceOf(SlotUnavailable)
  })

  it('其他錯誤回 null，交給呼叫端', () => {
    expect(slotErrorToast(new Error('x'), t)).toBeNull()
  })
})

describe('grantCalendarAccess', () => {
  it('系統詢問後授權：不開系統設定', async () => {
    const open = vi.fn(async () => {})
    const ok = await grantCalendarAccess({ request: async () => ({ access: 'granted', events: [] }), open })
    expect(ok).toBe(true)
    expect(open).not.toHaveBeenCalled()
  })

  it('已被拒或受限：打開系統設定的行事曆隱私頁', async () => {
    const open = vi.fn(async () => {})
    const ok = await grantCalendarAccess({ request: async () => ({ access: 'denied', events: [] }), open })
    expect(ok).toBe(false)
    expect(open).toHaveBeenCalledWith(CALENDAR_PRIVACY_URL)
  })

  it('詢問本身失敗也打開系統設定', async () => {
    const open = vi.fn(async () => {})
    await grantCalendarAccess({ request: async () => { throw new Error('no ipc') }, open })
    expect(open).toHaveBeenCalledWith(CALENDAR_PRIVACY_URL)
  })
})
