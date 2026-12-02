---
title: visual 基準在 ALMNC-119.1 之後過期；整理分頁的 E2E 定位方式
author: Scottchen
date: 2026-12-02
branch: almanac/ALMNC-119.6-workbench-organize
cost: { minutes: 18, tokens: 284969 }
touches:
  - messages/en.json
  - messages/zh-TW.json
  - messages/zh.json
  - src/app/core/main/decide/decide-screen.test.ts
  - src/app/core/main/decide/decide-screen.tsx
  - src/app/core/main/home/home-service.tsx
  - src/app/core/main/main-status-bar.test.ts
  - src/app/core/main/prompt-library/prompt-library-screen.tsx
  - src/app/core/main/research-map/research-map-entry.test.tsx
  - src/app/core/main/sidebar-v3/domains-tab.test.ts
---

## Watch out
- tests/e2e/visual 的 darwin 基準最後更新於 2026-12-01（ALMNC-113.2），早於 ALMNC-119.1（主導覽改六項，12-02）。之後在 dev 上跑 `pnpm test:visual`，總覽、工作台、對話、命令面板、設定等畫面都會因側欄主導覽差約 3,200 px 而失敗，跟當下的改動無關。
- ALMNC-119.6 只更新了它刻意改動的 4 張 knowledge-canvas／knowledge-tags 基準；其他畫面的基準要另外開卡，在 macOS 上統一更新。
- 判斷方式：看 test-results 的 *-diff.png，紅色只落在左側主導覽就是這個舊漂移。

## Decided
- 整理改成工作台第三個分頁後，分頁內容是 `<section aria-label="整理">`（organize-panel.tsx），所以 E2E 原本用的 `getByRole(region, { name: 整理 })` 不用改；需要進領域的 E2E 改用 tests/e2e/open-organize.ts 的 openKnowledgeDomain（走主導覽知識頁）。
