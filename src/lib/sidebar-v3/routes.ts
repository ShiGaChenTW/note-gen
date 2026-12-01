import { NAV_KEYS, type NavKey } from './nav'

export type V3Page = NavKey | 'organize' | 'threads'

const PAGE_ALIASES: Partial<Record<string, V3Page>> = {
  today: 'overview',
  decide: 'workbench',
  plan: 'calendar',
  week: 'calendar',
  chat: 'threads',
}

/** The old standalone Knowledge path belonged to the Organize tools. */
export const LEGACY_V3_PATHS = ['today', 'plan', 'week', 'organize', 'knowledge', 'threads', 'chat'] as const

export function resolveV3Page(value: string): V3Page | undefined {
  if (value === 'organize' || value === 'threads') return value
  return NAV_KEYS.find(key => key === value) ?? (Object.hasOwn(PAGE_ALIASES, value) ? PAGE_ALIASES[value] : undefined)
}

/** Older builds or launchers can leave a path or page ID in store.json. */
export function resolveStoredV3Page(value: string | undefined): V3Page | undefined {
  if (!value) return undefined

  const [path, query] = value.split('?')
  if (path === '/core/main') return resolveV3Page(new URLSearchParams(query).get('page') ?? '')
  if (path.startsWith('/core/')) {
    const [, , segment] = path.split('/')
    const legacy = LEGACY_V3_PATHS.find(page => page === segment)
    return legacy === 'knowledge' ? 'organize' : legacy && resolveV3Page(legacy)
  }
  return value === 'knowledge' ? 'organize' : resolveV3Page(value)
}

export function v3PageHref(page: V3Page) {
  return `/core/main?page=${page}`
}
