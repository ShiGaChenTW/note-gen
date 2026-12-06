// Fork（almanac ALMNC-126）：initConversations 要先等資料表建好再查 conversations，避免直接開 /core/threads 時丟 no such table。
import { beforeEach, describe, expect, it, vi } from 'vitest'

const order: string[] = []

vi.mock('@/db', () => ({
  initAllDatabases: vi.fn(async () => { order.push('init') }),
}))
vi.mock('@/db/conversations', () => ({
  getAllConversations: vi.fn(async () => { order.push('query'); return [{ id: 1, title: 't' }] }),
}))

describe('initConversations', () => {
  beforeEach(() => { order.length = 0 })

  it('先等 initAllDatabases 完成才查對話清單', async () => {
    const { default: useChatStore } = await import('./chat')
    await useChatStore.getState().initConversations()
    expect(order).toEqual(['init', 'query'])
    expect(useChatStore.getState().conversations).toHaveLength(1)
  })
})
