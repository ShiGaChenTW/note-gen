---
title: OpenUI identifies components by zod schema object; whole-page slots keep native React blocks behind a host context
author: Scottchen
date: 2026-12-02
branch: almanac/ALMNC-110.3-domain-page-pilot
cost: { minutes: 21, tokens: 374825 }
touches:
  - messages/en.json
  - messages/zh-TW.json
  - messages/zh.json
  - src/app/core/main/sidebar-v3/domains-tab.tsx
  - src/app/core/main/ui-slots/domain-page-preview.tsx
  - src/app/core/main/ui-slots/domain-page-slot.tsx
  - src/app/core/main/ui-slots/domain-page-view.tsx
  - src/app/core/main/ui-slots/domain-page.test.tsx
  - src/app/core/main/ui-slots/ui-slot-proposal-panel.test.tsx
  - src/app/core/main/ui-slots/ui-slot-proposal-panel.tsx
---

## Decided
- ALMNC-110.3 domain page pilot: OpenUI only decides order and visibility. Each native block (`DomainLinks`, `Position`, `StartHere`, `Chapters`, `KeyConclusions`, `OpenQuestions`, `CustomBlock` in `src/lib/ui-slots/domain-page-library.tsx`) is a no-prop component that asks `DomainPageHostContext` for the native React element, which `DomainDetail` (`src/app/core/main/sidebar-v3/domains-tab.tsx`) supplies through `header()`/`block()`. All clicks stay native, and the library never imports domains-tab.
- Page mode needs both `almanacUiSlotsV1` and the sub-flag `almanacUiSlotsDomainPageV1`, because it replaces how the native page is drawn instead of adding a block. With it off, the tools hide `domain-page` (`UI_SLOT_DISABLED`).
- Validation is per slot kind (`src/lib/ui-slots/programs.ts`): block slots use `validateLivePage` (root `Page`), the page slot uses `validateDomainPage` (root `DomainPage`, no native block twice). Both are built from `createPageValidator` in `live-pages/program.ts`.

## Watch out
- OpenUI keys components by their zod props **object**. If several components share one `z.object({})`, only the last one is registered, and the others fail with "Unknown component". Give each component its own `z.object({})`.
- The OpenUI `Renderer` wraps its output in two plain divs. That is why the `DomainPage` root renders its own `flex flex-col gap-5` and draws the fixed header itself, to match the native `article` layout.
- In E2E, a chapter heading's innerText also contains the 「升成同層 MOC」 button text. Take the first line when comparing heading order.
