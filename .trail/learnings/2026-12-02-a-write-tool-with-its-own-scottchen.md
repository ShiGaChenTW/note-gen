---
title: A write tool with its own preview needs ownApproval to reach the sidebar commander; .notegen is outside app sync
author: Scottchen
date: 2026-12-02
branch: almanac/ALMNC-110.2-partner-edit
cost: { minutes: 40, tokens: 348592 }
touches:
  - messages/en.json
  - messages/zh-TW.json
  - messages/zh.json
  - src-tauri/capabilities/desktop.json
  - src/app/core/main/chat/pending-agent-review.tsx
  - src/app/core/main/ui-slots/ui-slot-proposal-dock.tsx
  - src/app/core/main/ui-slots/ui-slot-proposal-panel.test.tsx
  - src/app/core/main/ui-slots/ui-slot-proposal-panel.tsx
  - src/app/core/main/ui-slots/ui-slot-view.tsx
  - src/app/core/main/ui-slots/ui-slot.test.tsx
---

## Decided
- ALMNC-110.2 slot edits (`src/lib/agent/tools/ui-slot-tools.ts`) show their own Apply/Discard preview and write only on Apply. They set `AgentTool.ownApproval`, which makes `AgentPermissionEngine` skip the generic approval panel (read-only mode still blocks them) and makes `buildSidebarCommanderTools` (`src/lib/commander/sidebar.ts`) pass them through instead of dropping every non-read tool. `sidebar.test.ts` guards this with the `'preview'` tool kind: only `ui_slot_propose_edit` may have it.
- Slot version history lives beside the slot files at `.notegen/slots/history/<id>/<UTC stamp>-NNN.openui`. A history entry with `default=1` and empty content means "the slot was on its default content".

## Watch out
- Don't import `@/stores/setting` at the top of a module that `runtime.ts` or `tool-registry.ts` imports. Runtime tests partially mock `@/lib/rag-agent-policy`, and the setting store pulls in `ragSettings`, so the whole suite fails at import. `uiSlotToolsAvailable()` loads the store with a dynamic import for this reason. Likewise, keep OpenUI (`live-pages/program`) dynamic in agent tools so the flag-off app never loads it.
- `.notegen/` is in `DEFAULT_SYNC_EXCLUDE_PATTERNS` (`src/config/sync-exclusions.ts`). Slot files and their history therefore move only with vault-folder sync (iCloud and similar), not the app's own file sync.
- `E2E_DEV=1` with a cold Turbopack server ran past Playwright's 120 s webServer timeout. Build the static version through the build lock and use `E2E_SKIP_BUILD=1` instead.
