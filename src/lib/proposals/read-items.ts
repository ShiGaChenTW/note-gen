// Fork（almanac ALMNC-122.8）：夥伴產生提案時讀過的內容（搜尋、資料源、筆記、MOC、日誌）。
// 產生提案時記進提案本身（Proposal.readItems，存在 store.json 的 collectItems），工作台的提案詳情攤成可點的 chip。
// 舊提案沒有這個欄位：不顯示這一區。這裡全是純函式，讀檔、查資料庫、開頁面由呼叫端注入。
import type { AgentTool, AgentToolResult } from '@/lib/agent/types'
import { parseDailyNotePath } from '@/lib/daily/format'
import { splitFrontmatter } from '@/lib/markdown/frontmatter-split'

export const READ_ITEM_KINDS = ['search', 'source', 'note', 'moc', 'journal'] as const
export type ReadItemKind = typeof READ_ITEM_KINDS[number]
export type NoteReadKind = Extract<ReadItemKind, 'note' | 'moc' | 'journal'>

export type ReadItem =
  | { kind: 'search', query: string }
  | { kind: 'source', sourceId: string, /** 記錄當下的資料源標題（來源刪掉後還看得出是哪一則）。 */ label?: string }
  | { kind: NoteReadKind, path: string }

/** 一則提案最多記幾項（避免一次大量搜尋把 store.json 撐大）。 */
export const MAX_READ_ITEMS = 60

const MAX_QUERY_CHARS = 120

export function readItemKey(item: ReadItem): string {
  if (item.kind === 'search') return `search:${item.query}`
  if (item.kind === 'source') return `source:${item.sourceId}`
  return `note:${item.path}`
}

/** 合併並去重（同一則筆記讀了兩次只算一項；後讀到的分類較準時以 MOC／日誌為準）。 */
export function mergeReadItems(base: readonly ReadItem[], added: readonly ReadItem[]): ReadItem[] {
  const out: ReadItem[] = [...base]
  const index = new Map(out.map((item, position) => [readItemKey(item), position]))
  for (const item of added) {
    const key = readItemKey(item)
    const at = index.get(key)
    if (at !== undefined) {
      const current = out[at]
      if (current.kind === 'note' && item.kind !== 'note' && 'path' in item) out[at] = item
      continue
    }
    if (out.length >= MAX_READ_ITEMS) break
    index.set(key, out.length)
    out.push(item)
  }
  return out
}

export interface DailyNoteOptions {
  dailyFolder: string
  dailyPattern?: string
}

/** 讀到的筆記是 MOC、日誌還是一般筆記。內容讀得到時看 frontmatter；每日筆記看路徑。 */
export function classifyNoteRead(path: string, content?: string, daily?: DailyNoteOptions): NoteReadKind {
  if (typeof content === 'string') {
    const { block } = splitFrontmatter(content)
    if (/^kind:\s*['"]?domain['"]?\s*(#.*)?$/m.test(block) || /^id:\s*['"]?M-/m.test(block)) return 'moc'
    if (/^type:\s*['"]?log['"]?\s*(#.*)?$/m.test(block)) return 'journal'
  }
  if (daily && /\.md$/i.test(path) && parseDailyNotePath(path, daily.dailyFolder, daily.dailyPattern) !== null) return 'journal'
  return 'note'
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function noteItem(path: string, content: unknown, daily?: DailyNoteOptions): ReadItem {
  return { kind: classifyNoteRead(path, typeof content === 'string' ? content : undefined, daily), path }
}

/** 一次讀取類工具呼叫 → 讀過的內容。只記成功的呼叫；不認得的工具回傳空陣列。 */
export function readItemsFromToolCall(
  name: string,
  input: Record<string, unknown>,
  result: Pick<AgentToolResult, 'ok' | 'data'>,
  daily?: DailyNoteOptions,
): ReadItem[] {
  if (!result.ok) return []
  const data = result.data
  switch (name) {
    case 'knowledge_search': {
      const query = nonEmpty(input.query)
      return query ? [{ kind: 'search', query: Array.from(query).slice(0, MAX_QUERY_CHARS).join('') }] : []
    }
    case 'note_read_file':
    case 'note_open_file': {
      const record = asRecord(data)
      const path = nonEmpty(record?.filePath) ?? nonEmpty(input.filePath)
      return path ? [noteItem(path, record?.content, daily)] : []
    }
    case 'note_read_files_batch': {
      const entries = Array.isArray(data) ? data.map(asRecord).filter(Boolean) as Record<string, unknown>[] : []
      const fromData = entries.flatMap(entry => {
        const path = nonEmpty(entry.filePath) ?? nonEmpty(entry.path)
        return path ? [noteItem(path, entry.content, daily)] : []
      })
      if (fromData.length) return fromData
      const paths = Array.isArray(input.filePaths) ? input.filePaths.map(nonEmpty).filter((path): path is string => !!path) : []
      return paths.map(path => noteItem(path, undefined, daily))
    }
    case 'knowledge_read_sources': {
      const requests = Array.isArray(input.requests) ? input.requests.map(asRecord) : []
      return requests.flatMap(request => {
        const key = nonEmpty(request?.sourceKey)
        // 只有 article:<路徑> 是筆記庫的筆記；畫布等其他來源不做 chip。
        return key?.startsWith('article:') && key.length > 'article:'.length ? [noteItem(key.slice('article:'.length), undefined, daily)] : []
      })
    }
    default:
      return []
  }
}

/** 檯面材料（Scott 放上檯面的資料源與筆記）也算夥伴讀過的內容。 */
export function readItemsFromDesk(materials: ReadonlyArray<{ title: string, path?: string, sourceId?: string }>, daily?: DailyNoteOptions): ReadItem[] {
  return materials.flatMap(material => {
    if (material.sourceId) return [{ kind: 'source', sourceId: material.sourceId, ...(material.title ? { label: material.title } : {}) } satisfies ReadItem]
    if (material.path) return [noteItem(material.path, undefined, daily)]
    return []
  })
}

/** 把讀取類工具包一層：成功執行後記下讀過的內容。原工具的行為與回傳值不變。 */
export function recordToolReads(tools: readonly AgentTool[], onRead: (items: ReadItem[]) => void, daily?: () => DailyNoteOptions | undefined): AgentTool[] {
  return tools.map(tool => {
    if (tool.risk !== 'read') return tool
    return {
      ...tool,
      execute: async (input, context) => {
        const result = await tool.execute(input, context)
        try {
          const items = readItemsFromToolCall(tool.name, input, result, daily?.())
          if (items.length) onRead(items)
        } catch (error) {
          console.warn('[proposals] read record skipped:', error)
        }
        return result
      },
    }
  })
}

/** 存檔讀回：不是陣列就當沒記（舊提案）；型別不對的項目只丟那一項。 */
export function parseReadItems(value: unknown): ReadItem[] | undefined {
  if (!Array.isArray(value)) return undefined
  const items: ReadItem[] = []
  for (const raw of value) {
    const entry = asRecord(raw)
    if (!entry) continue
    if (entry.kind === 'search' && nonEmpty(entry.query)) items.push({ kind: 'search', query: entry.query as string })
    else if (entry.kind === 'source' && nonEmpty(entry.sourceId)) {
      items.push({ kind: 'source', sourceId: entry.sourceId as string, ...(nonEmpty(entry.label) ? { label: entry.label as string } : {}) })
    } else if ((entry.kind === 'note' || entry.kind === 'moc' || entry.kind === 'journal') && nonEmpty(entry.path)) {
      items.push({ kind: entry.kind, path: entry.path as string })
    }
  }
  return items.slice(0, MAX_READ_ITEMS)
}

// ── 畫面用：chip 清單 ───────────────────────────────────────

export type ReadChipTarget = { type: 'source', sourceId: string } | { type: 'note', path: string }

export interface ReadChip {
  key: string
  kind: ReadItemKind
  label: string
  /** 點了打開什麼；搜尋沒有可打開的對象。 */
  target?: ReadChipTarget
  /** 來源已刪除：不可點，畫面註明。 */
  missing: boolean
}

/**
 * 來源還在不在：true＝在（資料源可帶回目前的 id，舊 id 會對到新編號）、false＝已刪除、undefined＝還沒查到（先當作在）。
 */
export interface ReadExistence {
  source: (sourceId: string) => boolean | string | undefined
  note: (path: string) => boolean | undefined
}

function noteLabel(path: string): string {
  return (path.split('/').pop() ?? path).replace(/\.md$/i, '') || path
}

/** 讀過的內容 → chip 清單（順序照讀的順序）。 */
export function buildReadChips(items: readonly ReadItem[], existence: ReadExistence): { total: number, chips: ReadChip[] } {
  const chips = items.map((item): ReadChip => {
    const key = readItemKey(item)
    if (item.kind === 'search') return { key, kind: 'search', label: item.query, missing: false }
    if (item.kind === 'source') {
      const found = existence.source(item.sourceId)
      const missing = found === false
      return {
        key,
        kind: 'source',
        label: item.label || item.sourceId,
        ...(missing ? {} : { target: { type: 'source', sourceId: typeof found === 'string' ? found : item.sourceId } }),
        missing,
      }
    }
    const missing = existence.note(item.path) === false
    return { key, kind: item.kind, label: noteLabel(item.path), ...(missing ? {} : { target: { type: 'note', path: item.path } }), missing }
  })
  return { total: chips.length, chips }
}
