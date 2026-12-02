---
title: "總覽招呼語的使用者名稱沒有設定欄位：暫讀 store.json userName"
author: Scottchen
date: 2026-12-01
branch: almanac/ALMNC-113.1-overview
cost: { minutes: 22, tokens: 304397 }
touches:
  - messages/en.json
  - messages/zh-TW.json
  - messages/zh.json
  - src/app/core/main/anywhere/command-palette.tsx
  - src/app/core/main/daily/daily-calendar.tsx
  - src/app/core/main/sidebar-v3/v3-entry-inventory.ts
  - src/app/core/main/today-v3/today-v3-screen.test.ts
  - src/app/core/main/today-v3/today-v3-screen.test.tsx
  - src/app/core/main/today-v3/today-v3-screen.tsx
  - src/app/core/main/today-v3/today-v3-style.test.ts
---

## Decided
- ALMNC-113.1 總覽招呼語要「接設定裡的使用者名稱」，但 App 目前沒有任何使用者名稱設定（setting store 只有 github/gitlab/gitea username；agent-memory 的 scott_preferences 是自由文字）。
- 暫定讀 store.json 的 `userName`（src/lib/overview/user-name.ts），沒值就只寫早安／午安／晚安；之後補設定 UI 時寫同一個鍵。
## Watch out
- 主導覽 `sidebarV3.nav.today` 改成「總覽」後，daily-calendar.tsx 的日期按鈕原本借用這個鍵當「今天」提示，已改用 `today.calendarNav.today`；別再借 nav 鍵當日期文字。
- 側欄文字一改，visual 基準 16 張全部會變，要在 macOS 用 `pnpm test:visual --update-snapshots` 重產。
