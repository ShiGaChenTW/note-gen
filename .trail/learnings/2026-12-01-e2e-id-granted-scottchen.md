---
title: "總覽 E2E：日誌要帶 id、接受秘書時段要行事曆 granted、工作台審核含日誌任務"
author: Scottchen
date: 2026-12-01
branch: almanac/ALMNC-113.3-overview-e2e
cost: { minutes: 26, tokens: 212293 }
touches:
  - tests/e2e/tauri-mock.ts
  - tests/e2e/overview.spec.ts
---

## Watch out
- 今天日誌沒有 frontmatter id 時，索引就緒後 id-scan-service 會補號改寫檔案，修改時間變新，今日誌整理剛整理完就被標「有新內容」（時序不穩）。E2E 的日誌一律先帶合法 id（tests/e2e/overview.spec.ts）。
- 接受秘書時段提案（src/lib/timeslots/apply.ts）要求 calendar access 為 granted，否則丟 SlotUnavailable、按鈕看似沒反應。tauri-mock 原本固定回 unavailable，已加 setupTauriMock(page, { calendarAccess: 'granted' })，預設不變。
- 工作台審核件數（側欄「工作台 N 件」、總覽狀態格）除了收集提案，也把日誌裡今天／逾期的任務列成「日程」項，而且稍晚才載入。斷言要寫完整數字等它落定，不要只比「1 件」，不然會搶在載入前通過。
## Decided
- 秘書時段提案在 E2E 直接照 service.ts 的形狀放進 store.json collectItems（id scheduler:<workspace>:<date>，proposal 帶 slot），不走模型挑時段。
