// Fork（almanac ALMNC-56.6，RPT-2026-009 V08、V09、V13、V14、V15）：V3 元件的樣式「lint」。
// 掃 V3 元件的原始碼，擋下繞過 token 的寫法：
// - V08：任意字級 text-[11px]、text-[12.5px]…（11／13／15 px 用 text-ui-numeric／text-ui-compact／text-ui-emphasis，12／14 px 用 text-xs／text-sm）
// - V09：字重只用 500（font-medium）與 600（font-semibold）；font-normal 只用來把繼承來的粗體還原成內文字重。
//   字距：不設（ALMNC-120 S7，設計規範 v1.1：區段標題 11px／500、無字距）；大標題可用 tracking-tight，tracking-normal 用來還原繼承的字距。
// - V13：唯一彩色（text-brand、bg-brand…）只出現在白名單用途：連結、已勾選任務、caret、筆記內文的引用色條（ALMNC-79.1：介面元件不用引言色條）。
//   2026-12-03 Scott 定案（ALMNC-120）：白名單放寬，另加選中狀態、主要按鈕、月曆選中日、選中的夥伴方塊。
// - V14：圓角三級 --r-sm（4）、--r-ctl（6）、--r-panel（12）（ALMNC-120，設計規範 v1.1）；舊名 --r-kbd、--r、--r-row、--r-md 是過渡期別名。圓形用 rounded-full。
// - V15：鍵盤提示用 components/ui/kbd.tsx（不直接寫 <kbd>）；閱讀寬度用 max-w-ui-reading（不寫 max-w-[720px]）。
// - 調色盤顏色：不寫 text-red-500 這類 Tailwind 調色盤色，用 token（danger、success-ink、ink⋯）。
// - 原生 select：V3 用下拉選單（DropdownMenu），不用原生 <select>（白名單內的既有用法除外）。
// - token 兩層（ALMNC-122.10）：元件只用語意層（text-ink、bg-sel、var(--line-strong)…），不直接用原始層 --raw-*／--hue-*，
//   也不寫色碼（#hex、rgb()、hsl()、oklch()…，包含 Tailwind 任意值 bg-[#fff]、shadow-[…_rgba(…)] 與 style 物件）。
// 記錄／新增資料源對話框（mark/）新舊介面共用，V3 才有的部分抽到 mark/record-dialog-v3.tsx，掃那個檔案（ALMNC-56 重跑稽核）。
// classic 專用與行動版的檔案不在掃描範圍。
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(__dirname, '../../..')

/** V3 元件：側欄、工作台、對話、收集、今天、筆記清單、components/v3、編輯區上下兩條工具列。 */
const TARGETS = [
  'app/core/main/sidebar-v3',
  'app/core/main/decide',
  'app/core/main/threads',
  'app/core/main/collect',
  'app/core/main/today-v3',
  'app/core/main/note-list',
  'components/v3',
  'components/ui/kbd.tsx',
  'app/core/main/sidebar-row.ts',
  'app/core/main/editor/editor-note-toolbar.tsx',
  'app/core/main/editor/markdown/bottom-format-toolbar.tsx',
  'app/core/main/mark/record-dialog-v3.tsx',
]

function sourceFiles(path: string): string[] {
  const absolute = join(SRC, path)
  if (statSync(absolute).isFile()) return [absolute]
  return readdirSync(absolute).flatMap(name => sourceFiles(join(path, name)))
}

const FILES = TARGETS.flatMap(sourceFiles).filter(file => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))

/** 新舊介面共用的元件：只檢查 v3: 變體（classic 的類別維持原樣）。 */
const DUAL_MODE = new Set(['components/ui/kbd.tsx', 'app/core/main/sidebar-row.ts', 'components/v3/toolbar.tsx'])

interface Hit { file: string, line: number, match: string, text: string }

/** 類別前面可以有任意變體（v3:、hover:、md:、[&_svg]:…）。ALMNC-120：收進任意變體，v3:[&_svg]:text-brand 才會被當成 V3 類別檢查。 */
const VARIANTS = String.raw`(?<![\w-])(?:(?:[\w-]+(?:-\[[^\]]*\])?|\[[^\]]*\]):)*`

/** everyMode：新舊介面共用的檔案也整個檔案檢查（不只 v3: 變體），用在不分介面都不該出現的寫法。 */
function scan(pattern: RegExp, allowed: (hit: Hit) => boolean = () => false, everyMode = false): Hit[] {
  const hits: Hit[] = []
  for (const file of FILES) {
    readFileSync(file, 'utf8').split('\n').forEach((text, index) => {
      for (const match of text.matchAll(pattern)) {
        const hit = { file: relative(SRC, file), line: index + 1, match: match[0], text: text.trim() }
        if (!everyMode && DUAL_MODE.has(hit.file) && !/^v3:/.test(hit.match) && !hit.match.startsWith('<')) continue
        if (!allowed(hit)) hits.push(hit)
      }
    })
  }
  return hits
}

const show = (hits: Hit[]) => hits.map(hit => `${hit.file}:${hit.line}  ${hit.match}`)

/**
 * V13 白名單：唯一彩色只給連結、已勾選任務、caret、筆記內文的引用色條（在 editor CSS，不在元件裡）。
 * 2026-12-03 Scott 定案（ALMNC-120）：放寬，另加選中狀態（--sel 底＋brand 圖示）、主要按鈕、月曆選中日、選中的夥伴方塊。
 * 每一筆都寫明用途；新的用法要先確認屬於這八種，再加進來。
 */
type BrandPurpose = 'link' | 'checked-task' | 'caret' | 'quote-bar' | 'selected' | 'primary-button' | 'calendar-selected-day' | 'agent-selected'
const BRAND_ALLOWLIST: Array<{ file: string, contains: string, purpose: BrandPurpose }> = [
  // 今天頁：日誌「打開／建立」與「全部」是文字連結；待辦已勾選的勾選框
  { file: 'app/core/main/today-v3/today-v3-screen.tsx', contains: "item.done ? 'border-brand bg-brand text-brand-ink'", purpose: 'checked-task' },
  // 工作台需處理清單：「查看全部 N 件」文字連結
  { file: 'app/core/main/decide/decide-needs.tsx', contains: 'text-brand outline-none hover:underline', purpose: 'link' },
  // ALMNC-120：側欄與清單共用的選中樣式（--sel 底、brand 圖示）
  { file: 'app/core/main/sidebar-row.ts', contains: "export const SIDEBAR_ROW_ACTIVE = ", purpose: 'selected' },
  { file: 'app/core/main/sidebar-row.ts', contains: "export const SELECTED_RAISED = 'v3:bg-sel v3:[&_svg]:text-brand'", purpose: 'selected' },
  // ALMNC-120：工具列按下／亮起的圖示按鈕（和側欄選中同一種樣式）
  { file: 'components/v3/toolbar.tsx', contains: "export const TOOLBAR_ICON_BUTTON_ACTIVE = 'bg-active text-ink v3:bg-sel v3:text-brand'", purpose: 'selected' },
  // ALMNC-120.3：側欄頂端整寬的「＋ 新增資料源」主要按鈕
  // ALMNC-120.4：側欄夥伴列——選中的夥伴方塊（--sel 底＋brand 字），以及執行中圓點（原型 layout-2col.html 的 .ag.run::after 用 brand，歸在夥伴方塊的標示）
  { file: 'app/core/main/sidebar-v3/sidebar-v3.tsx', contains: "const COMPANION_SELECTED = 'bg-sel font-semibold text-brand", purpose: 'agent-selected' },
  { file: 'app/core/main/sidebar-v3/sidebar-v3.tsx', contains: "const RUNNING_DOT = ", purpose: 'agent-selected' },
  // ALMNC-120 S4：月曆日格（日誌月曆、側欄月曆、今天頁週列共用）選中＝brand 實心、今天＝brand 內框
  { file: 'components/v3/date-navigation.tsx', contains: "? 'bg-brand font-semibold text-brand-ink'", purpose: 'calendar-selected-day' },
  { file: 'components/v3/date-navigation.tsx', contains: "today ? 'font-semibold text-brand ring-1 ring-brand ring-inset'", purpose: 'calendar-selected-day' },
]

/** 原生 select 的既有用法：工作台檯面的連結／歸類選單（已用 token 圓角與邊框，RPT-2026-009 沒有列）。新的用法改用 DropdownMenu。 */
const NATIVE_SELECT_ALLOWLIST = ['app/core/main/decide/desk.tsx']

describe('V3 style lint (RPT-2026-009)', () => {
  it('scans the V3 component sources', () => {
    expect(FILES.length).toBeGreaterThan(30)
  })

  it('V08: no arbitrary font sizes such as text-[10.5px] or text-[13px]', () => {
    expect(show(scan(new RegExp(`${VARIANTS}text-\\[\\d+(?:\\.\\d+)?(?:px|rem|em)\\]`, 'g')))).toEqual([])
  })

  it('V09: font weights are only 500 and 600 (font-normal only resets inherited bold)', () => {
    expect(show(scan(new RegExp(`${VARIANTS}font-(?:\\[\\d+\\]|thin|extralight|light|bold|extrabold|black)(?![\\w-])`, 'g')))).toEqual([])
    expect(show(scan(/fontWeight\s*:/g))).toEqual([])
  })

  it('V09: no label tracking (section labels are 11px／500, untracked); headings may use tracking-tight', () => {
    const allowed = new Set(['tracking-normal', 'tracking-tight'])
    expect(show(scan(new RegExp(`${VARIANTS}tracking-(?:\\[[^\\]]+\\]|[a-z]+)`, 'g'), hit => allowed.has(hit.match.replace(/^.*:/, ''))))).toEqual([])
  })

  it('V13: the accent colour appears only in allow-listed uses (links, checked tasks, caret, quote bar)', () => {
    const pattern = new RegExp(`${VARIANTS}(?:text|bg|border|ring|fill|stroke|decoration|outline|caret|accent|from|to|via)-brand(?:-ink)?(?:\\/\\d+)?(?![\\w-])`, 'g')
    const hits = scan(pattern, hit => BRAND_ALLOWLIST.some(entry => hit.file === entry.file && hit.text.includes(entry.contains)))
    expect(show(hits)).toEqual([])
    // 白名單每一筆都還對得到程式碼（程式改了就要回來檢查）
    for (const entry of BRAND_ALLOWLIST) {
      expect(scan(pattern).some(hit => hit.file === entry.file && hit.text.includes(entry.contains)), entry.contains).toBe(true)
    }
  })

  // ALMNC-120（設計規範 v1.1）：三級 --r-sm／--r-ctl／--r-panel；舊名是指過去的別名，過渡期仍可用，新程式用新名
  it('V14: radii only use --r-sm, --r-ctl, --r-panel or their legacy aliases (rounded-full for circles)', () => {
    const ok = /^rounded(?:-[trblse]{1,2})?-(?:\((?:--r-sm|--r-ctl|--r-panel|--r-kbd|--r|--r-row|--r-md)\)|full|none)$/
    const pattern = new RegExp(`${VARIANTS}rounded(?:-[trblse]{1,2})?(?:-\\[[^\\]]+\\]|-\\([^)]+\\)|-[a-z0-9]+)?(?![\\w-])`, 'g')
    expect(show(scan(pattern, hit => ok.test(hit.match.replace(/^.*:/, ''))))).toEqual([])
  })

  it('palette colours: no Tailwind palette colours such as text-red-500 (use tokens like text-danger)', () => {
    const palette = 'red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone'
    const pattern = new RegExp(`${VARIANTS}(?:text|bg|border|ring|fill|stroke|decoration|outline|caret|accent|from|to|via|shadow)-(?:${palette})-\\d{2,3}(?:\\/\\d+)?(?![\\w-])`, 'g')
    expect(show(scan(pattern))).toEqual([])
  })

  // ALMNC-122.10：原始層只給語意層引用；元件換色要改語意 token，不直接拿色階或色碼
  it('token layers: components use semantic tokens only (no --raw-*／--hue-* and no literal colour codes)', () => {
    const comment = (hit: Hit) => /^(?:\/\/|\/\*|\*)/.test(hit.text)
    expect(show(scan(/--(?:raw|hue)-[\w-]+/g, () => false, true))).toEqual([])
    expect(show(scan(/(?<![a-zA-Z0-9-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/g, comment, true))).toEqual([])
    expect(show(scan(/(?<=['"`[_(,:])#[0-9a-fA-F]{3,8}(?![\w-])/g, comment, true))).toEqual([])
  })

  it('native select: V3 uses DropdownMenu instead of <select>', () => {
    expect(show(scan(/<select\b/g, hit => NATIVE_SELECT_ALLOWLIST.includes(hit.file)))).toEqual([])
  })

  it('record／add-source dialog: the V3-only parts live in mark/record-dialog-v3.tsx and the shared dialog uses them under V3', () => {
    const dialog = readFileSync(join(SRC, 'app/core/main/mark/unified-record-dialog.tsx'), 'utf8')
    expect(FILES.map(file => relative(SRC, file))).toContain('app/core/main/mark/record-dialog-v3.tsx')
    expect(dialog).toMatch(/isV3 \? V3_STOP_RECORDING_CLASS : 'text-red-500 hover:text-red-600'/)
    expect(dialog).toMatch(/\{isV3 \? \(\s*<V3TypeRow/)
    expect(dialog).toContain('<ImportProgress kind={importBusy} />')
  })

  it('V06: primary buttons in 對話, 收集, 工作台 share V3_BUTTON_SHAPE and the Button colours (no manual bg-invert)', () => {
    const read = (file: string) => readFileSync(join(SRC, file), 'utf8')
    // ALMNC-120（設計規範 v1.1）：按鈕高 28、圓角 6
    expect(read('components/v3/button-shape.ts')).toContain("export const V3_BUTTON_SHAPE = 'h-7 rounded-(--r-ctl)'")
    for (const file of [
      'app/core/main/threads/threads-screen.tsx',
      'app/core/main/collect/collect-screen.tsx',
      'app/core/main/decide/review-card.tsx',
      'app/core/main/decide/desk.tsx',
    ]) {
      const text = read(file)
      expect(text, file).toContain('V3_BUTTON_SHAPE')
      expect(text, file).not.toMatch(/<Button\b[^>]*bg-invert/)
    }
    expect(read('app/core/main/decide/review-card.tsx')).toMatch(/BTN_PRIMARY = 'border-transparent bg-primary text-primary-foreground hover:bg-primary\/80'/)
  })

  it('V11: no hand-rolled section headings (faint h2／h3) — use SectionLabel', () => {
    expect(show(scan(/<h[2-4]\b[^>]*text-faint/g))).toEqual([])
  })

  it('V15: keyboard hints use components/ui/kbd.tsx; reading width uses max-w-ui-reading', () => {
    expect(show(scan(/<kbd\b/g, hit => hit.file === 'components/ui/kbd.tsx'))).toEqual([])
    expect(show(scan(new RegExp(`${VARIANTS}max-w-\\[\\d+px\\]`, 'g')))).toEqual([])
  })
})

// ALMNC-122.5：CSS token 命名禁則。Tailwind v4 的 @theme 用 --color-*、--shadow-*、--radius-*、--font-*、--text-*、--ease-*…
// 這些命名空間產生 utility；自訂 token 若同名，容易在 @theme 裡寫成 --shadow-x: var(--shadow-x) 而循環失效，或悄悄蓋掉 Tailwind 預設。
// - 規則 1：@theme 以外（:root、[data-ui] 等）定義的 token 不得用 Tailwind 命名空間；改用 fork 前綴（--sh-*、--r-*、--motion-*、--typeface-*、--hue-*）。
// - 規則 2：任何 token 不得自我引用，也不得互相引用成環。
// - 規則 3：@theme 區塊裡的 token 是刻意註冊給 Tailwind 用的（例如 --color-brand 讓 bg-brand 可用），不受規則 1 限制；
//   但若和 Tailwind 預設同名（等於覆寫預設），要列進 THEME_OVERRIDE_ALLOWLIST 並寫明理由。
const TOKEN_CSS = ['app/fork-theme.css', 'app/fork-tokens.css', 'app/globals.css']
const TW_NAMESPACES = [
  'color', 'font', 'font-weight', 'text', 'text-shadow', 'tracking', 'leading', 'breakpoint', 'container', 'spacing',
  'radius', 'shadow', 'inset-shadow', 'drop-shadow', 'blur', 'perspective', 'aspect', 'ease', 'animate', 'default',
]
const TW_NAMESPACE = new RegExp(`^--(?:${TW_NAMESPACES.join('|')})(?:-|$)`)

/** @theme 以外仍可使用命名空間的名稱（上游／shadcn 既有慣例）。每一筆寫明理由，且必須仍對得到定義。 */
const ROOT_NAMESPACE_ALLOWLIST: Array<{ name: string, reason: string }> = [
  { name: '--radius', reason: 'shadcn 基底圓角，@theme 的 --radius-sm／md／lg… 由它計算。Tailwind 的同名 --radius 只在 deprecated 的 @theme default inline reference，utility 寫死值、不讀 :root。' },
  { name: '--shadow', reason: '上游 globals.css 的 HSL 色值三元組（image-editor.css 用 hsl(var(--shadow) / 12%)）。Tailwind 的同名 --shadow 同樣是 inline reference，不讀 :root。' },
]

/** @theme 裡刻意覆寫 Tailwind 預設的 token。新的覆寫要先確認是刻意的，再加進來。 */
const THEME_OVERRIDE_ALLOWLIST: Array<{ pattern: RegExp, reason: string }> = [
  { pattern: /^--radius-(?:sm|md|lg|xl|2xl|3xl|4xl)$/, reason: 'shadcn：rounded-* 依 --radius 縮放' },
  { pattern: /^--font-(?:sans|mono)$/, reason: '介面字型與等寬字型（--notegen-app-font-family、--typeface-code）' },
  { pattern: /^--ease-(?:out|in-out)$/, reason: '動態曲線（設計簡報 §3.5，--motion-ease-*）' },
  { pattern: /^--color-(?:orange|amber|yellow|lime|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink)-\d+$/, reason: '單色原則：V3 下具名彩色改成暖灰（--hue-*）' },
]

interface TokenDecl { file: string, line: number, name: string, value: string, inTheme: boolean, selector: string }

/** 讀出 CSS 裡所有自訂屬性的宣告，並標記是否在 @theme 區塊內（含巢狀）。 */
function parseTokens(file: string): TokenDecl[] {
  const raw = readFileSync(join(SRC, file), 'utf8')
  const text = raw.replace(/\/\*[\s\S]*?\*\//g, comment => comment.replace(/[^\n]/g, ' '))
  const decls: TokenDecl[] = []
  const stack: boolean[] = []
  const preludes: string[] = []
  let start = 0
  const statement = (end: number) => {
    const chunk = text.slice(start, end)
    const match = /^(\s*)(--[\w-]+)\s*:([\s\S]*)$/.exec(chunk)
    if (!match) return
    const offset = start + match[1].length
    decls.push({ file, line: text.slice(0, offset).split('\n').length, name: match[2], value: match[3].trim(), inTheme: stack.at(-1) ?? false, selector: preludes[0] ?? '' })
  }
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === ';') {
      statement(i)
      start = i + 1
    } else if (char === '{') {
      const prelude = text.slice(start, i).trim()
      stack.push((stack.at(-1) ?? false) || prelude.startsWith('@theme'))
      preludes.push(prelude.replace(/\s+/g, ' '))
      start = i + 1
    } else if (char === '}') {
      statement(i)
      stack.pop()
      preludes.pop()
      start = i + 1
    }
  }
  return decls
}

const TOKENS = TOKEN_CSS.flatMap(parseTokens)
const where = (decl: TokenDecl) => `${decl.file}:${decl.line}  ${decl.name}`
const references = (value: string) => [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map(match => match[1])

describe('CSS token naming (ALMNC-122.5)', () => {
  it('parses the token files (@theme and :root declarations)', () => {
    expect(TOKENS.filter(decl => decl.inTheme).length).toBeGreaterThan(50)
    expect(TOKENS.filter(decl => !decl.inTheme).length).toBeGreaterThan(100)
    expect(TOKENS.find(decl => decl.name === '--shadow-dialog')?.inTheme).toBe(true)
    expect(TOKENS.find(decl => decl.name === '--sh-dialog')?.inTheme).toBe(false)
  })

  it('rule 1: tokens outside @theme do not use Tailwind namespaces (--color-*, --shadow-*, --font-*…)', () => {
    const allowed = new Set(ROOT_NAMESPACE_ALLOWLIST.map(entry => entry.name))
    const hits = TOKENS.filter(decl => !decl.inTheme && TW_NAMESPACE.test(decl.name) && !allowed.has(decl.name))
    expect(hits.map(where)).toEqual([])
    for (const entry of ROOT_NAMESPACE_ALLOWLIST) {
      expect(TOKENS.some(decl => !decl.inTheme && decl.name === entry.name), entry.name).toBe(true)
    }
  })

  it('rule 2: no token references itself, directly or through a cycle', () => {
    expect(TOKENS.filter(decl => references(decl.value).includes(decl.name)).map(where)).toEqual([])
    const graph = new Map<string, Set<string>>()
    for (const decl of TOKENS) {
      const edges = graph.get(decl.name) ?? new Set<string>()
      for (const ref of references(decl.value)) edges.add(ref)
      graph.set(decl.name, edges)
    }
    const cycles: string[] = []
    const state = new Map<string, 'visiting' | 'done'>()
    const visit = (name: string, path: string[]) => {
      if (state.get(name) === 'done') return
      if (state.get(name) === 'visiting') {
        cycles.push([...path.slice(path.indexOf(name)), name].join(' → '))
        return
      }
      state.set(name, 'visiting')
      for (const next of graph.get(name) ?? []) visit(next, [...path, name])
      state.set(name, 'done')
    }
    for (const name of graph.keys()) visit(name, [])
    expect(cycles).toEqual([])
  })

  it('rule 3: @theme tokens that override a Tailwind default are allow-listed', () => {
    const defaults = readFileSync(join(SRC, '../node_modules/tailwindcss/theme.css'), 'utf8')
    const defaultNames = new Set([...defaults.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map(match => match[1]))
    expect(defaultNames.has('--shadow-sm')).toBe(true)
    const overrides = TOKENS.filter(decl => decl.inTheme && defaultNames.has(decl.name))
    expect(overrides.filter(decl => !THEME_OVERRIDE_ALLOWLIST.some(entry => entry.pattern.test(decl.name))).map(where)).toEqual([])
    for (const entry of THEME_OVERRIDE_ALLOWLIST) {
      expect(overrides.some(decl => entry.pattern.test(decl.name)), String(entry.pattern)).toBe(true)
    }
  })
})

// ALMNC-122.10：V3 色彩 token 分兩層（規則寫在 docs/design/v3-design-rules.md「設計 token」）。
// - 原始層 --raw-*：只在 fork-theme.css 的 :root:where([data-ui="v3"]) 定義一次，值是字面色值、不引用別的 token；深色主題不覆寫。
// - 語意層：fork-theme.css 的 V3 主題區塊（:root／.dark 加 :where([data-ui="v3"])）裡其他 token 不寫字面色值，只指向 --raw-* 或別的語意 token。
//   例外：陰影 --sh-* 是合成效果，保留字面值；shadcn 的 HSL 三元組（--background…）不是色碼，不在此限。
// - 每個 --raw-* 都要有語意 token 用到（沒人用的色階要刪掉）。
const RAW_LAYER_SELECTOR = ':root:where([data-ui="v3"])'
const COLOR_LITERAL = /#[0-9a-fA-F]{3,8}(?![\w-])|(?<![a-zA-Z0-9-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/
const THEME_TOKENS = TOKENS.filter(decl => decl.file === 'app/fork-theme.css')
const isRaw = (decl: TokenDecl) => decl.name.startsWith('--raw-')

describe('CSS token layers: raw → semantic (ALMNC-122.10)', () => {
  it('raw tokens are declared once, in the V3 raw block, as literal colours', () => {
    const raws = TOKENS.filter(isRaw)
    expect(raws.length).toBeGreaterThan(20)
    expect(raws.filter(decl => decl.file !== 'app/fork-theme.css' || decl.selector !== RAW_LAYER_SELECTOR).map(where)).toEqual([])
    expect(raws.filter(decl => !COLOR_LITERAL.test(decl.value) || /var\(/.test(decl.value)).map(where)).toEqual([])
    const names = raws.map(decl => decl.name)
    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([])
  })

  it('raw token names follow --raw-<family>-<step>[-a<per-mille>]', () => {
    const ok = /^--raw-(?:white|black|[a-z]+-\d{1,4})(?:-a\d{3})?$/
    expect(TOKENS.filter(isRaw).filter(decl => !ok.test(decl.name)).map(where)).toEqual([])
  })

  it('semantic tokens in V3 blocks hold no literal colours (only --raw-* or other semantic tokens; --sh-* shadows excepted)', () => {
    const themeBlocks = new Set([RAW_LAYER_SELECTOR, '.dark:where([data-ui="v3"])'])
    const hits = THEME_TOKENS.filter(decl => themeBlocks.has(decl.selector) && !isRaw(decl) && !decl.name.startsWith('--sh-') && COLOR_LITERAL.test(decl.value))
    expect(hits.map(where)).toEqual([])
    // 深色主題確實改指原始層（防止整段被搬回字面值時這條規則失效）
    expect(THEME_TOKENS.find(decl => decl.selector === '.dark:where([data-ui="v3"])' && decl.name === '--bg')?.value).toMatch(/^var\(--raw-/)
  })

  it('every raw token is used by a semantic token', () => {
    const used = new Set(TOKENS.filter(decl => !isRaw(decl)).flatMap(decl => references(decl.value)))
    expect(TOKENS.filter(isRaw).filter(decl => !used.has(decl.name)).map(where)).toEqual([])
  })
})
