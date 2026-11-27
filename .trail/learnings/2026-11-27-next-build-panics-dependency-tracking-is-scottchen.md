---
title: "next build panics (Dependency tracking is disabled) when stores/setting-level modules gain imports: Turbopack chunk explosion"
author: Scottchen
date: 2026-11-27
branch: almanac/vam-96-catchup-dev
cost: { minutes: 1, tokens: 2393 }
touches:
  - src/config/sync-exclusions.ts
  - next.config.ts
  - playwright.config.ts
---

## Decided
- `src/config/sync-exclusions.ts` keeps its own copy of the research-item detection and must not import `src/lib/research-map/*` or a new module. `stores/setting` imports it, so it sits on almost every dynamic-import chain. `research-device-local.test.ts` checks the copy against `proposal-adapter`.
- Measured server chunks / compile time: pre-merge research line d982799f 2,843 / 31s; dev 423e39df 26,720 / 3.3min; merged with the fix 43,564 / 7.5min. Turbopack emits per-availability async loader chunks, mostly ~1 KB stubs.

## Tried and ruled out
- Clearing `.next` and retrying: the panic repeated 5/5 (two worktrees) while the pure merge commit built (one sample). Folding the new module (which pulled proposal-adapter under sync-exclusions) back in made it build (one sample); the exact import edge was not isolated further.
- Treating it as an E2E-only problem: `pnpm test:e2e` fails first only because it runs `pnpm build`, which the desktop app build also needs.

## Watch out
- vitest and tsc pass while `pnpm build` panics, so run a real build after adding imports to widely imported modules.
- The merged line has little margin: any new dynamic-import edge or hot-module dependency may bring the panic back. The build used ~20 GB RSS at 90s.
