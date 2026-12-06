// Fork（almanac ALMNC-9）：⌘K 命令面板的搜尋合併與排序。純函式、無 I/O。
// 同一個輸入框同時查筆記與指令（含外掛命令）：先算每一項的分數，再依分數分組排序。

// Fork（almanac ALMNC-93）：canvas＝既有畫布（「開啟畫布：<名稱>」）。
// Fork（almanac ALMNC-122.7）：proposal＝工作台的待審提案（只在有查詢時列出）。
export type PaletteKind = 'command' | 'plugin' | 'proposal' | 'canvas' | 'note'

export interface PaletteItem {
  id: string
  kind: PaletteKind
  title: string
  /** 第二行字：筆記的資料夾、外掛名稱 */
  subtitle?: string
  /** 額外可搜尋的字：別名、標籤、描述 */
  keywords?: string[]
  /** 毫秒；筆記與畫布用來在分數相同時排新的在前，空查詢時當「最近」 */
  mtime?: number
  /** Fork（almanac ALMNC-122.7）：選中時行內展開的摘要（提案摘要）；筆記的前幾行由面板另外讀 */
  detail?: string
  /** Fork（almanac 命令面板評審）：指令的分類；「>」只列指令時照分類分組 */
  group?: PaletteCommandGroup
  /** Fork（almanac 命令面板評審）：空查詢時列出的指令（V3 主頁）與順序；沒有就只在搜尋時出現 */
  homeRank?: number
  /** Fork（almanac 命令面板評審）：同樣相符時排前面的加分（常用指令，例如 ⌘N 新增筆記） */
  boost?: number
}

/** 指令分類，順序就是「>」模式的分組順序 */
export const PALETTE_COMMAND_GROUPS = ['navigate', 'create', 'ai', 'view', 'tools'] as const
export type PaletteCommandGroup = typeof PALETTE_COMMAND_GROUPS[number]

export interface PaletteSection {
  kind: PaletteKind
  items: PaletteItem[]
  /** 指令依分類拆開時的分類（空查詢的主頁、「>」模式） */
  group?: PaletteCommandGroup
}

export interface PaletteOptions {
  /** 每個區塊最多顯示幾項 */
  limits?: Partial<Record<PaletteKind, number>>
}

// Fork（almanac 命令面板評審）：有查詢時指令最多 10 項（導覽統一用「前往」後，打「前往」要看得到全部 10 個去處）
const DEFAULT_LIMITS: Record<PaletteKind, number> = { command: 10, plugin: 6, proposal: 5, canvas: 6, note: 8 }
/** 空查詢時主頁列幾項（其他主頁有側欄與 ⌘1–7，要找再打字） */
const EMPTY_COMMAND_LIMIT = 3
/** 空查詢時筆記只列最近幾則 */
const RECENT_NOTE_LIMIT = 5
/** 空查詢時畫布只列最近幾張 */
const RECENT_CANVAS_LIMIT = 3
const KIND_ORDER: PaletteKind[] = ['command', 'plugin', 'proposal', 'canvas', 'note']
/** 空查詢：先列最近的筆記與畫布（「我剛剛在做什麼」），最後是前幾個 V3 主頁（外掛命令、其他指令要打字或用「>」才列） */
const EMPTY_KIND_ORDER: PaletteKind[] = ['note', 'canvas', 'command']
/** Fork（almanac ALMNC-122.7）：「>」開頭只列指令（含外掛命令） */
const COMMAND_KINDS: readonly PaletteKind[] = ['command', 'plugin']
/** 只列指令時每個區塊最多幾項（指令清單不長，全部列出） */
const COMMAND_MODE_LIMIT = 100
const RECENT_LIMITS: Partial<Record<PaletteKind, number>> = { canvas: RECENT_CANVAS_LIMIT, note: RECENT_NOTE_LIMIT }

function norm(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase()
}

function isSubsequence(token: string, text: string): boolean {
  let at = 0
  for (const ch of text) {
    if (ch === token[at]) at += 1
    if (at === token.length) return true
  }
  return false
}

const WORD_BOUNDARY = /[\s/\\\-_.:·]/

/** 單一詞在標題的分數：完全相同 > 開頭 > 詞首 > 包含 > 依序出現的字母。0 表示沒中。 */
function titleScore(token: string, title: string): number {
  if (title === token) return 120
  if (title.startsWith(token)) return 100
  const at = title.indexOf(token)
  if (at > 0 && WORD_BOUNDARY.test(title[at - 1])) return 80
  if (at >= 0) return 60
  if (token.length >= 2 && isSubsequence(token, title)) return 25
  return 0
}

function tokenScore(token: string, item: PaletteItem, title: string, subtitle: string, keywords: string[]): number {
  let best = titleScore(token, title)
  if (keywords.includes(token)) best = Math.max(best, 55)
  else if (keywords.some(keyword => keyword.includes(token))) best = Math.max(best, 40)
  if (subtitle.includes(token)) best = Math.max(best, 30)
  return best
}

/** 查詢拆成空白分隔的詞，每個詞都要中（AND）；回傳平均分數，0 表示不符合。 */
export function scorePaletteItem(item: PaletteItem, query: string): number {
  const tokens = norm(query).split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return 1
  const title = norm(item.title)
  const subtitle = norm(item.subtitle ?? '')
  const keywords = (item.keywords ?? []).map(norm)
  let total = 0
  for (const token of tokens) {
    const score = tokenScore(token, item, title, subtitle, keywords)
    if (score === 0) return 0
    total += score
  }
  // 同分時短標題稍微靠前
  return total / tokens.length - Math.min(title.length, 100) * 0.05 + (item.boost ?? 0)
}

function byScoreThenRecency(a: { item: PaletteItem, score: number }, b: { item: PaletteItem, score: number }): number {
  if (b.score !== a.score) return b.score - a.score
  const mtime = (b.item.mtime ?? 0) - (a.item.mtime ?? 0)
  if (mtime !== 0) return mtime
  return a.item.title.localeCompare(b.item.title)
}

/**
 * Fork（almanac ALMNC-122.7）：拆查詢。「>」開頭＝只列指令，其餘字才是搜尋詞。
 */
export interface ParsedPaletteQuery {
  mode: 'all' | 'commands'
  text: string
}

export function parsePaletteQuery(query: string): ParsedPaletteQuery {
  const trimmed = query.trim()
  if (trimmed.startsWith('>')) return { mode: 'commands', text: trimmed.slice(1).trim() }
  return { mode: 'all', text: trimmed }
}

export function buildPaletteSections(items: PaletteItem[], query: string, options: PaletteOptions = {}): PaletteSection[] {
  const { mode, text: trimmed } = parsePaletteQuery(query)
  const commandsOnly = mode === 'commands'
  const limits = commandsOnly
    ? { ...DEFAULT_LIMITS, ...options.limits, command: COMMAND_MODE_LIMIT, plugin: COMMAND_MODE_LIMIT }
    : { ...DEFAULT_LIMITS, ...options.limits }
  const pool = commandsOnly ? items.filter(item => COMMAND_KINDS.includes(item.kind)) : items

  // Fork（almanac 命令面板評審）：「>」只列指令時照分類分組（前往、新增、AI、檢視、工具），外掛命令另成一組
  if (commandsOnly) {
    const sections: PaletteSection[] = []
    const ranked = pool
      .map(item => ({ item, score: trimmed ? scorePaletteItem(item, trimmed) : 1 }))
      .filter(entry => entry.score > 0)
    // 有搜尋詞照分數排；只有「>」時主頁照 ⌘1–7 排前面，其他維持原順序
    if (trimmed) ranked.sort(byScoreThenRecency)
    else ranked.sort((a, b) => (a.item.homeRank ?? Infinity) - (b.item.homeRank ?? Infinity))
    for (const group of PALETTE_COMMAND_GROUPS) {
      const picked = ranked.filter(entry => entry.item.kind === 'command' && (entry.item.group ?? 'tools') === group).map(entry => entry.item)
      if (picked.length > 0) sections.push({ kind: 'command', group, items: picked })
    }
    const plugins = ranked.filter(entry => entry.item.kind === 'plugin').map(entry => entry.item)
    if (plugins.length > 0) sections.push({ kind: 'plugin', items: plugins })
    return sections
  }

  if (!trimmed) {
    const sections: PaletteSection[] = []
    for (const kind of EMPTY_KIND_ORDER) {
      if (kind === 'command') {
        const home = pool
          .filter(item => item.kind === 'command' && item.homeRank !== undefined)
          .sort((a, b) => a.homeRank! - b.homeRank!)
          .slice(0, EMPTY_COMMAND_LIMIT)
        if (home.length > 0) sections.push({ kind: 'command', group: 'navigate', items: home })
        continue
      }
      const recent = RECENT_LIMITS[kind] ?? limits[kind]
      const picked = pool.filter(item => item.kind === kind).sort((a, b) => (b.mtime ?? 0) - (a.mtime ?? 0)).slice(0, recent)
      if (picked.length > 0) sections.push({ kind, items: picked })
    }
    return sections
  }

  const grouped = new Map<PaletteKind, Array<{ item: PaletteItem, score: number }>>()
  for (const item of pool) {
    const score = scorePaletteItem(item, trimmed)
    if (score <= 0) continue
    const list = grouped.get(item.kind) ?? []
    list.push({ item, score })
    grouped.set(item.kind, list)
  }

  const sections = KIND_ORDER
    .filter(kind => grouped.has(kind))
    .map(kind => {
      const ranked = grouped.get(kind)!.sort(byScoreThenRecency)
      return { kind, top: ranked[0].score, items: ranked.slice(0, limits[kind]).map(entry => entry.item) }
    })
  // 最相符的區塊排最前；同分時維持 指令 > 外掛 > 待審提案 > 畫布 > 筆記
  sections.sort((a, b) => b.top - a.top || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
  return sections.map(({ kind, items: picked }) => ({ kind, items: picked }))
}

/**
 * Fork（almanac ALMNC-122.7）：最後一列「交給夥伴」要送出的文字；只列指令（>）或空查詢時沒有這一列。
 */
export function handOffText(query: string): string | null {
  const { mode, text } = parsePaletteQuery(query)
  return mode === 'all' && text ? text : null
}

/**
 * Fork（almanac 命令面板評審）：要不要提議「交給夥伴」。單一個英數字詞（沒有空白、沒有中日韓文字，例如亂打的 zzqqxx）
 * 多半是打錯或找檔名，不提議；中文詞、多個詞、句子才提議。
 */
export function canHandOff(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return false
  return /\s/.test(trimmed) || /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(trimmed)
}

/** 請求型開頭（幫我整理…、查…、summarize…） */
const REQUEST_START = /^(?:幫我|帮我|請|请|整理|查|找|寫|写|安排|提醒|規劃|规划|總結|总结|摘要|翻譯|翻译|列出|比較|比较|please\b|help\b|summari[sz]e\b|draft\b|plan\b|find\b|write\b)/i
/** 超過幾個字就當成一句話 */
const SENTENCE_CHARS = 8

/**
 * Fork（almanac 命令面板評審）：查詢像一句話或一個請求（有空白、8 個字以上、或用「幫我」「整理」「查」這類詞開頭），
 * 標題又都不符合時，使用者多半是要交給夥伴，不是要搜內文。
 */
export function looksLikeRequest(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return false
  return /\s/.test(trimmed) || Array.from(trimmed).length >= SENTENCE_CHARS || REQUEST_START.test(trimmed)
}

/** 交給哪位夥伴：記住的那位還在（且啟用）就用他，否則用清單第一位（指揮官排最前）。 */
export function pickPartner<T extends { id: string }>(partners: readonly T[], preferredId: string | null): T | null {
  return partners.find(partner => partner.id === preferredId) ?? partners[0] ?? null
}

/** 鍵盤切換夥伴：step=1 下一位、-1 上一位，頭尾相接。回傳新的夥伴 id；沒有夥伴回傳 null。 */
export function cyclePartner(partners: readonly { id: string }[], currentId: string | null, step: 1 | -1): string | null {
  if (partners.length === 0) return null
  const at = partners.findIndex(partner => partner.id === currentId)
  const from = at < 0 ? 0 : at
  return partners[(from + step + partners.length) % partners.length]!.id
}

const PREVIEW_LINE_CHARS = 120

/** Fork（almanac 命令面板評審）：去掉行內 Markdown 記號（Wiki 連結、連結、粗斜體、刪除線、螢光、行內程式碼），只留文字。 */
export function stripInlineMarkdown(line: string): string {
  return line
    .replace(/!?\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/!?\[\[([^\]]+)\]\]/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|==)(.+?)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1')
}

/**
 * Fork（almanac ALMNC-122.7）：選中筆記時行內展開的前幾行。去掉 frontmatter、空行、和標題相同的第一個標題列，
 * 標題井號與清單記號拿掉，每行最多 120 字。
 */
export function notePreviewLines(content: string, title: string, maxLines = 3): string[] {
  let body = content.replace(/^\uFEFF/, '')
  if (body.startsWith('---\n') || body.startsWith('---\r\n')) {
    const end = body.search(/\r?\n---\s*(?:\r?\n|$)/)
    if (end >= 0) body = body.slice(end).replace(/^\r?\n---\s*/, '')
  }
  const lines: string[] = []
  for (const raw of body.split(/\r?\n/)) {
    const line = stripInlineMarkdown(raw.trim().replace(/^#{1,6}\s+/, '').replace(/^(?:[-*+]\s+(?:\[[ xX]\]\s+)?|>\s*)/, '')).trim()
    if (!line) continue
    if (lines.length === 0 && /^#{1,6}\s/.test(raw.trim()) && line === title) continue
    lines.push(line.length > PREVIEW_LINE_CHARS ? `${Array.from(line).slice(0, PREVIEW_LINE_CHARS).join('')}…` : line)
    if (lines.length >= maxLines) break
  }
  return lines
}

/**
 * Fork（almanac 命令面板評審）：筆記列第二行顯示的資料夾名稱。日誌資料夾（含子資料夾）顯示「日誌」；
 * 其他只顯示最後一層，去掉排序用的數字前綴（「10 Projects/12 京都旅行」→「京都旅行」）。搜尋仍比對完整路徑。
 */
export function paletteFolderLabel(folder: string, { dailyFolder, journal }: { dailyFolder: string, journal: string }): string {
  if (!folder) return ''
  const daily = dailyFolder.replace(/^\/+|\/+$/g, '')
  if (daily && (folder === daily || folder.startsWith(`${daily}/`))) return journal
  const last = folder.split('/').filter(Boolean).at(-1) ?? folder
  return last.replace(/^\d+[\s._-]+(?=\S)/, '')
}

/** 把筆記路徑轉成面板用的標題與資料夾 */
export function noteTitleParts(path: string): { title: string, folder: string } {
  const parts = path.split('/')
  const file = parts.pop() ?? path
  const dot = file.lastIndexOf('.')
  return { title: dot > 0 ? file.slice(0, dot) : file, folder: parts.join('/') }
}
