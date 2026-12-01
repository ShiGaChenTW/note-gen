---
title: "Fresh worktree: build out/ before pnpm test:e2e; device-local caches go in localStorage, not store.json"
author: Scottchen
date: 2026-12-01
branch: almanac/ALMNC-113.2-journal-digest
cost: { minutes: 37, tokens: 240628 }
touches:
  - messages/en.json
  - messages/zh-TW.json
  - messages/zh.json
  - src/app/core/main/fork-services.tsx
  - src/app/core/main/today-v3/today-v3-screen.test.tsx
  - src/app/core/main/today-v3/today-v3-screen.tsx
  - src/app/core/main/today-v3/use-overview-data.ts
  - tests/e2e/visual/__screenshots__/darwin/command-palette-dark.png
  - tests/e2e/visual/__screenshots__/darwin/command-palette-light.png
  - tests/e2e/visual/__screenshots__/darwin/overview-dark.png
---

## Watch out
- In a fresh worktree with no out/, `pnpm test:e2e` builds inside Playwright's webServer and the cold `next build --turbopack` exceeded the 600s webServer timeout (ALMNC-113.2). Run `pnpm build` first, then `E2E_SKIP_BUILD=1 pnpm test:e2e`.
- store.json is synced to other devices by default (sync-exclusions.ts is a blacklist). For a per-device cache (today's journal digest, src/lib/overview/journal-digest-cache.ts) use localStorage instead of adding a store.json key, so sync-exclusions.ts needs no change.
- vitest `unit` project runs in node (Node 25 has its own experimental localStorage; `// @vitest-environment jsdom` still gave undefined). Stub `window.localStorage` with vi.stubGlobal in unit tests (see journal-digest-store.test.ts).
