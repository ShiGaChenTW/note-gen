---
title: E2E CI 的 next build 被 runner OOM 打掛：建置峰值約 20 GB，超過 16 GB runner
author: Scottchen
date: 2026-11-30
branch: almanac/almnc-103-no-upstream-telemetry
cost: { minutes: 2, tokens: 9810 }
touches:
  - ".github/workflows/e2e.yml"
  - next.config.ts
---

## Decided
- `.github/workflows/e2e.yml` 在 `pnpm build` 前把 swap 擴成 20 GB（/mnt/swapfile）。11/29 ALMNC-96 合進 dev 後，所有 PR 的 E2E 都在「Build static export」第 9–14 分鐘出現 `The runner has received a shutdown signal`，測試根本沒跑到；這不是程式錯，是 runner（公開 repo，16 GB）被 OOM。
- 本機（Mac Studio）`/usr/bin/time -l pnpm build` 量到 maximum resident set size ≈ 20.4 GB，Compiled 9.8 分鐘。

## Tried and ruled out
- `experimental.turbopackMemoryLimit = 6 GB`：峰值反而 22.3 GB，時間不變，已還原。
- 找單一超大檔：c104d897..39092e34 只是約 2.8 萬行 research-map 程式與測試，沒有病態大檔。

## Watch out
- 看到 E2E 在 build 步驟「canceled / shutdown signal」先看是不是記憶體，不要去查測試。swap 不夠時再考慮 larger runner 或讓建置改走 webpack。
