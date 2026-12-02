---
title: E2E mock 沒處理 plugin_list_installed，外掛主機啟動中斷，『沒有連線』的斷言會空過
author: Scottchen
date: 2026-11-30
branch: almanac/almnc-103-no-upstream-telemetry
cost: { minutes: 1, tokens: 6382 }
touches:
  - tests/e2e/tauri-mock.ts
  - tests/e2e/startup-network.spec.ts
  - src/lib/plugins/host.ts
---

## Decided
- 驗外掛主機啟動後的行為時，`setupTauriMock` 一定要給 `pluginPackages`（沒裝外掛給 `[]`），並且配一支「裝了市集外掛」的對照測試。沒給時 mock 回 `null`，`mergeInstalled` 丟錯，錯誤只寫進外掛 log，畫面和 `pageerror` 都看不出來。
- 裝過市集外掛的人，啟動與每 30 分鐘仍會抓市集目錄（不抓下載統計）：撤銷清單靠這份目錄送到前端和 Rust（ALMNC-103）。沒裝過就不連。

## Watch out
- `invoked.includes('plugin_list_installed')` 只代表命令送出去了，不代表主機有跑到後面。
