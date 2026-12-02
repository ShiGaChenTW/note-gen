---
title: "新增一個小模組就讓 next build --turbopack 內部 panic，併回既有模組後建置成功"
author: Scottchen
date: 2026-11-30
branch: almanac/almnc-103-no-upstream-telemetry
cost: { minutes: 1, tokens: 6382 }
touches:
  - src/lib/plugins/internal-types.ts
  - src/lib/plugins/host.ts
---

## Decided
- `autoRefreshPluginMarket` 放在 `src/lib/plugins/internal-types.ts`，不另開檔。獨立成 `market-auto-refresh.ts` 時（ALMNC-103，next 15.3.2），`next build --turbopack` 失敗 4 次：`TurbopackInternalError: Dependency tracking is disabled so invalidation is not allowed`。`tsc`、`vitest`、`lint` 都是綠的，錯誤訊息也不指到任何檔案。

## Tried and ruled out
- 清掉 `.next`、拿掉 pnpm 直接跑 `next build`、`RUST_BACKTRACE=full`（沒有符號）都沒用。
- 不是環境問題：同一個 worktree 切到基底 commit 建得起來。把外掛市集那組改動還原後也建得起來。

## Watch out
- 根本原因沒找到。再遇到這個 panic，用二分法找最近新增或刪除的模組。
