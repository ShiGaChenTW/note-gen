---
title: dev 0.40 moved settings page bodies into lazy components; fork changes to ai/sync/settings-dialog pages must be re-applied in the new files
author: Scottchen
date: 2026-11-29
branch: almanac/settings-cleanup
cost: { minutes: 20, tokens: 157249 }
---

## Decided
- Merging dev e5460a0c into almanac/settings-cleanup (PR #165): take dev's thin ai/page.tsx, sync/page.tsx, mobile sync/page.tsx and settings-dialog.tsx, then re-apply fork logic in ai/ai-settings.tsx, components/settings-dialog-tabs.tsx (settingPages map, e.g. partners), sync/sync-settings.tsx and mobile/setting/pages/sync/mobile-sync-settings.tsx (isSyncPlatformListed / isOneDriveListed).
- Upstream removed the mobile chat header Wiki button entirely, so the V3-only hide became moot.

## Watch out
- These moves auto-merge silently when the fork only touched a few lines: check that the fork's change still exists in the new file (e.g. a hard-coded zh string fixed in ai/page.tsx came back in ai-settings.tsx).
- Tests that source-grep settings-dialog.tsx for the page map must now read settings-dialog-tabs.tsx.
- quick-record-v3-flow.test.ts used a fixed 50-round wait; after the merge the first request needs more rounds, so it now waits on a 5 s deadline.
- The new initial-setup sync step (use-sync-provider-options) still lists Gitee/OneDrive; on Android OneDrive is the only cloud-folder option there, so it was not hidden.
