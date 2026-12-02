import { expect, it } from 'vitest'
import { resolveStoredV3Page, resolveV3Page } from './routes'

it.each([
  ['today', 'overview'],
  ['plan', 'calendar'],
  ['week', 'calendar'],
  ['organize', 'organize'],
  ['threads', 'threads'],
  ['chat', 'threads'],
  ['journal', 'journal'],
  ['todos', 'todos'],
  ['knowledge', 'knowledge'],
] as const)('resolves V3 page %s to %s', (value, page) => {
  expect(resolveV3Page(value)).toBe(page)
})

it.each([
  ['/core/today', 'overview'],
  ['/core/plan', 'calendar'],
  ['/core/organize', 'organize'],
  ['/core/knowledge', 'organize'],
  ['/core/knowledge/domains', 'organize'],
  ['/core/threads', 'threads'],
  ['/core/main?page=plan', 'calendar'],
  ['threads', 'threads'],
] as const)('restores saved V3 entry %s as %s', (value, page) => {
  expect(resolveStoredV3Page(value)).toBe(page)
})

it('leaves unrelated app and mobile routes to the startup router', () => {
  for (const value of [undefined, '/core/main', '/core/setting', '/mobile/chat', 'constructor']) {
    expect(resolveStoredV3Page(value)).toBeUndefined()
  }
})
