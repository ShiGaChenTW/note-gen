import { describe, expect, it } from 'vitest'
import {
  COLLECT_TABS, KNOWLEDGE_TABS, NAV_KEYS,
  activeNavKey, buildAgentRows, buildNav, runningAgentCount, type NavVisibility,
} from './nav'

const closed: NavVisibility = {
  home: false, decide: false, collect: false, inbox: false, week: false, mainPage: null,
}

describe('sidebar v3 nav', () => {
  it('lists the six main pages in order and leaves sources inside the workbench', () => {
    expect(buildNav({ decideCount: 0, todoCount: 0, visibility: closed }).map(row => row.key))
      .toEqual(['overview', 'workbench', 'calendar', 'journal', 'todos', 'knowledge'])
    expect(NAV_KEYS).not.toContain('collect')
  })

  it('only counts workbench and to-dos; clamps invalid counts', () => {
    const counts = (decideCount: number, todoCount: number) =>
      buildNav({ decideCount, todoCount, visibility: closed }).map(row => row.count)
    expect(counts(3, 7)).toEqual([0, 3, 0, 0, 7, 0])
    expect(counts(4.9, -2)).toEqual([0, 4, 0, 0, 0, 0])
  })

  it('marks no row active while the workspace is showing', () => {
    expect(buildNav({ decideCount: 1, todoCount: 0, visibility: closed }).some(row => row.active)).toBe(false)
  })

  it('marks the current main page active, including both workbench tabs', () => {
    const cases: Array<[Partial<NavVisibility>, string]> = [
      [{ home: true }, 'overview'],
      [{ decide: true }, 'workbench'],
      [{ collect: true }, 'workbench'],
      [{ inbox: true }, 'workbench'],
      [{ week: true }, 'calendar'],
      [{ mainPage: 'journal' }, 'journal'],
      [{ mainPage: 'todos' }, 'todos'],
      [{ mainPage: 'knowledge' }, 'knowledge'],
    ]
    for (const [open, key] of cases) {
      const rows = buildNav({ decideCount: 0, todoCount: 0, visibility: { ...closed, ...open } })
      expect(rows.filter(row => row.active).map(row => row.key)).toEqual([key])
    }
    expect(activeNavKey(closed)).toBeNull()
  })

  it('keeps the existing tools available on their separate pages', () => {
    expect(COLLECT_TABS).toEqual(['collect', 'inbox'])
    expect(KNOWLEDGE_TABS).toEqual(['timeline', 'canvases', 'noteTags', 'domains', 'prompts'])
  })
})

describe('sidebar v3 agents', () => {
  const agents = [
    { id: 'a', name: 'Mia', role: 'commander' as const, enabled: true },
    { id: 'b', name: 'Leo', role: 'secretary' as const, enabled: true },
    { id: 'c', name: 'Nora', role: 'researcher' as const, enabled: false },
  ]

  it('counts agents with a queued or running task, once each', () => {
    const rows = buildAgentRows(agents, [
      { kind: 'agent:a', status: 'running' },
      { kind: 'agent:a', status: 'queued' },
      { kind: 'agent:b', status: 'completed' },
      { kind: 'chat', status: 'running' },
    ])
    expect(rows.map(row => row.running)).toEqual([true, false, false])
    expect(runningAgentCount(rows)).toBe(1)
  })

  it('ignores tasks of disabled or unknown agents', () => {
    const rows = buildAgentRows(agents, [
      { kind: 'agent:c', status: 'running' },
      { kind: 'agent:zzz', status: 'running' },
    ])
    expect(runningAgentCount(rows)).toBe(0)
  })

  it('returns no rows without agents', () => {
    expect(buildAgentRows([], [{ kind: 'agent:a', status: 'running' }])).toEqual([])
  })
})
