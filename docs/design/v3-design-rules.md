# V3 設計規範

V3 介面（`<html data-ui="v3">`）的實作規則。每一節由對應的卡片建立，之後的卡片往下補自己的一節，不要改寫別節。

## 目錄

1. [設計 token](#設計-token)（ALMNC-122.10）
2. 提案風險分級（待補）
3. 中文文案規則（待補）

---

## 設計 token

> 建立：ALMNC-122.10。相關檔案：`src/app/fork-theme.css`（token 定義）、`src/app/fork-tokens.css`（Tailwind 類別對應）、`src/app/core/main/v3-style-lint.test.ts`（規則檢查）、`src/app/fork-theme-layers.test.ts`（最終值比對）。

V3 的色彩 token 分成兩層：

| 層 | 放什麼 | 誰可以用 |
| --- | --- | --- |
| 原始層 `--raw-*` | 字面色值（色階），每個值只定義一次 | 只有語意層 |
| 語意層 | 用途名稱：面、文字、線、狀態、強調 | 元件、其他 CSS |

元件只用語意層。要換顏色時改語意層指到哪個原始色，元件不用動。

classic 介面（`data-ui="classic"`）的色票維持原本的單層寫法，不套用兩層規則。

### 原始層命名

格式：`--raw-<色系>-<步階>`，帶透明度時再加 `-a<千分比>`。

- **色系**：`white`、`black`（純白、純黑，不帶步階）、`paper`（亮色主題的中性色）、`charcoal`（G2 炭黑，深色主題的中性色）、`teal`（品牌青綠）、`red`（danger）、`green`（success）。新色系要先和 PM 確認（V3 是單色原則，彩色只有品牌青綠，紅綠只給 danger／success）。
- **步階**：`1000 − HSL 亮度 × 1000`，四捨五入成整數。越大越暗，例如 `#fcfcfd` 的 HSL 亮度是 99.0%，步階是 10，名稱是 `--raw-paper-10`。同一個值算出來的名字一定相同。
- **透明度**：`-a` 加三位數千分比。`rgba(25, 25, 25, 0.05)` 是 `#191919`（paper-902）加 5% 不透明度，名稱是 `--raw-paper-902-a050`；純白 9% 是 `--raw-white-a090`。
- 值照原樣寫（`#ffffff`、`rgba(25, 25, 25, 0.05)`），不要改寫格式，最終值比對測試是逐字比的。

步階可以用這段算（瀏覽器主控台或 Node）：

```js
const step = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return Math.round(1000 - (Math.max(r, g, b) + Math.min(r, g, b)) / 2 / 255 * 1000) }
step('#48484d') // 708 → --raw-charcoal-708
```

### 語意層命名

| 類別 | token | Tailwind 類別 |
| --- | --- | --- |
| 面（surface） | `--bg`、`--panel`、`--chrome`、`--list`、`--sunken`、`--statusbar`、`--menu` | `bg-bg`、`bg-panel`、`bg-chrome`、`bg-list`… |
| 文字（text） | `--ink`、`--note-ink`、`--muted-ink`、`--faint`、`--invert-ink`、`--brand-accent-ink` | `text-ink`、`text-muted-ink`、`text-faint`… |
| 線（border） | `--line`、`--line-strong`、`--line-soft` | `border-line`、`border-line-strong`… |
| 狀態 | `--hover`、`--active`、`--sel`、`--invert`、`--danger`、`--success-ink` | `bg-hover`、`bg-sel`、`text-danger`… |
| 強調（accent） | `--brand-accent`、`--caret` | `text-brand`、`bg-brand`（白名單見 v3-style-lint 的 V13） |
| 效果 | `--raised-bg`、`--raised-line`、`--sh-*`、`--scrollbar-thumb*` | `selected-raised`、`shadow-dialog`… |

語意 token 的值只能是：

- `var(--raw-…)`，或
- 另一個語意 token 的別名，例如 `--caret: var(--brand-accent)`、深色的 `--statusbar: var(--chrome)`。

不能寫字面色值。例外：陰影 `--sh-*` 是多層合成值，保留字面值；shadcn 的 HSL 三元組（`--background`、`--primary`…）給上游元件和自訂主題用，格式不同，不在兩層規則內，但要和對應的語意 token 保持同色（改語意層時一起改）。

`fork-tokens.css` 的 `--hue-*` 是把 Tailwind 調色盤（`text-orange-500` 這類）在 V3 下改成暖灰的對應，不屬於兩層結構，元件也不准直接用。

### 新增 token 的步驟

1. 先找既有語意 token 能不能用。能用就直接用，不要新增。
2. 需要新顏色時，在 `fork-theme.css` 的「原始層」區塊（`:root:where([data-ui="v3"])` 的第一段）照命名規則加 `--raw-*`。已有同值的原始色就直接用，不重複定義。
3. 在語意層加用途名稱：亮色寫在「語意層（亮色）」區塊，深色寫在 `.dark:where([data-ui="v3"])` 區塊，兩邊都指向原始層。
4. 元件要用 Tailwind 類別時，在 `fork-tokens.css` 的 `@theme inline` 加 `--color-<名稱>: var(--<名稱>)`。不要用 Tailwind 的命名空間（`--color-*`、`--shadow-*`…）當 `:root` 的 token 名稱（ALMNC-122.5 規則 1）。
5. 跑 `npx vitest run src/app/core/main/v3-style-lint.test.ts src/app/fork-theme-layers.test.ts`。

### 深色主題怎麼覆寫

- 深色主題（`.dark:where([data-ui="v3"])`）只覆寫語意層，把語意 token 改指到另一個原始色，例如亮色 `--bg: var(--raw-paper-10)`、深色 `--bg: var(--raw-charcoal-882)`。
- 原始層只定義一次，深色主題不重新定義 `--raw-*`。
- 亮色沒有、深色才有的 token（例如 `--chrome`、`--list`、`--sel`、`--line-strong`），亮色要先給一個別名當暫時值（目前分別指到 `--panel`、`--bg`、`--active`、`--line`），元件在兩個主題下都拿得到值。

### 改色值

最終值比對測試（`src/app/fork-theme-layers.test.ts`）會算出 classic／V3 × 亮／暗四種情況下每個 token 展開 `var()` 後的值，和 `src/app/__fixtures__/fork-theme-resolved.json` 比對。只調整結構時，這支測試必須全過。

刻意改顏色時：先確認要改，再執行 `UPDATE_FORK_THEME_FIXTURE=1 npx vitest run src/app/fork-theme-layers.test.ts` 更新 fixture，並在 PR 說明改了哪些值。

### v3-style-lint 擋什麼

`src/app/core/main/v3-style-lint.test.ts` 和 token 有關的規則：

元件（測試裡 `TARGETS` 列出的 V3 元件，含新舊介面共用的檔案）：

- 不准引用原始層：`var(--raw-…)`、`bg-(--raw-…)`、`--hue-*` 都擋。
- 不准寫色碼：`#hex`（在引號、`[`、`_`、`(`、`,`、`:` 後面）、`rgb()`／`rgba()`／`hsl()`／`hsla()`／`hwb()`／`lab()`／`lch()`／`oklab()`／`oklch()`。Tailwind 任意值（`bg-[#fff]`、`shadow-[0_0_0_1px_rgba(…)]`）和 `style` 物件都算。註解行不算。
- 不准用 Tailwind 調色盤色（`text-red-500` 這類），改用 `text-danger` 等語意類別。
- 要在任意值裡用顏色時，用語意 token：`shadow-[inset_0_0_0_1px_var(--line-strong)]`。

CSS（`fork-theme.css`）：

- `--raw-*` 只能定義在原始層區塊，值必須是字面色值、不能引用別的 token，名稱不能重複，名稱要符合 `--raw-<色系>-<步階>[-a<千分比>]`。
- V3 亮色、深色主題區塊裡的其他 token 不能寫字面色值（`--sh-*` 除外）。
- 每個 `--raw-*` 都要有語意 token 用到；沒人用的原始色要刪掉。
- 沿用 ALMNC-122.5：token 不能自我引用或互相引用成環。
