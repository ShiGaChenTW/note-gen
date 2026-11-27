---
title: "research data is device-local: V3 sync AND the legacy settings sync both carry collectItems"
author: Scottchen
date: 2026-11-27
branch: almanac/vam-96-catchup-dev
cost: { minutes: 1, tokens: 2393 }
touches:
  - src/config/sync-exclusions.ts
  - src/lib/almanac-sync/tables/proposals.ts
  - src/stores/collect.ts
  - src/lib/almanac-sync/tables/app.ts
  - src/lib/research-map/decision-state.ts
---

## Decided
- Research journal lives only in local SQLite, so research collect items, their proposalTrail / workbenchAside entries and `researchQuarantineV1` never sync. V3 uses the table's `retain` (remote research rows count as absent: no import, delete or tombstone) plus a filtered local read.
- With V3 off, `collectItems` goes through settings sync (`filterSyncData`). Every path that writes synced settings into store.json must use `writeSyncedSetting` / `deleteSyncedSetting`, which re-read the live value.

## Tried and ruled out
- `retain` alone: `afterMerge` rewrites drafter agent aliases from the unfiltered snapshot, which breaks the card's author check and quarantines it on next load.
- Filtering only the local read: a remaining sync base then looks like a local delete and emits a tombstone.

## Watch out
- If collect is not ready, its item list is empty; V3 sync must call `readyCollect()` or it tombstones every synced item on other devices.
- ops do sync, so another device sees research ops without a journal; `undoResearchOps` reports them as missing and never uses generic undo.
- A test that leaves the collect store's 300 ms delayed save pending can overwrite the next test's seeded store.
