// Fork（almanac ALMNC-114）：使用者名稱的正規化與讀取。
import { describe, expect, it, vi } from 'vitest'
import { normalizeUserName, USER_NAME_MAX_LENGTH, useUserNameStore } from './user-name'

vi.mock('@tauri-apps/plugin-store', () => ({ Store: { load: async () => { throw new Error('no tauri') } } }))

describe('使用者名稱', () => {
  it('去掉前後空白、中間連續空白縮成一個；不是字串為空', () => {
    expect(normalizeUserName('  Scott  ')).toBe('Scott')
    expect(normalizeUserName('Scott   Chen')).toBe('Scott Chen')
    expect(normalizeUserName('   ')).toBe('')
    expect(normalizeUserName(42)).toBe('')
    expect(normalizeUserName(undefined)).toBe('')
  })

  it(`超過 ${USER_NAME_MAX_LENGTH} 字截掉（以字元算，不切壞 emoji）`, () => {
    expect(normalizeUserName('名'.repeat(60))).toHaveLength(USER_NAME_MAX_LENGTH)
    expect(Array.from(normalizeUserName('🙂'.repeat(60)))).toHaveLength(USER_NAME_MAX_LENGTH)
  })

  it('讀不到 store.json（瀏覽器預覽）：空字串，仍標成 ready', async () => {
    useUserNameStore.setState({ name: '', ready: false })
    await useUserNameStore.getState().load()
    expect(useUserNameStore.getState()).toMatchObject({ name: '', ready: true })
  })
})
