// Fork（almanac ALMNC-111.1）：V3 指令面板「搜尋內文」的純函式（從 classic 側欄搜尋 sidebar-search.tsx 搬過來的做法）。
// 內文符合：逐篇找關鍵字（不分大小寫），記下第一個命中位置（打開筆記時捲到那裡）與前後文片段。
// 相關內容：searchKnowledge 的結果（關鍵字＋語意），去掉已在內文符合裡的筆記，片段取第一段。
// 這裡只處理筆記（.md）；記錄與畫布不在這張卡的範圍。
import type { KnowledgeSearchCandidate } from '@/types/knowledge'
import { noteTitleParts } from './palette-search'

export interface FulltextArticle {
  path: string
  article: string
}

export interface FulltextHit {
  /** 工作區相對路徑 */
  path: string
  title: string
  folder: string
  /** 命中段落（已把換行與連續空白壓成一個空格） */
  snippet: string
  /** 第一個命中位置在原文的索引；相關內容沒有 */
  matchIndex?: number
  /** 原文裡命中的次數；相關內容沒有 */
  count?: number
}

export interface HighlightSegment {
  text: string
  match: boolean
}

const SNIPPET_BEFORE = 30
const SNIPPET_AFTER = 90
const ELLIPSIS = '…'

const isNotePath = (path: string) => path.toLowerCase().endsWith('.md')
const collapse = (text: string) => text.replace(/\s+/g, ' ')

/** Fork（almanac 命令面板評審）：片段的一行去掉 Markdown 記號（標題、清單、引用、粗斜體、程式碼、連結），只留文字。 */
function plainLine(line: string): string {
  return line.trim()
    .replace(/^#{1,6}\s+/, '')
    .replace(/^>\s*/, '')
    .replace(/^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, '')
    .replace(/!?\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/!?\[\[([^\]]+)\]\]/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|==)(.+?)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1')
}

const BLOCK_START = /^\s*(?:#{1,6}\s|>|[-*+]\s|\d+[.)]\s)/

/**
 * 片段文字：每行去掉 Markdown 記號；清單、標題、引用這類區塊開頭或空行之後用「·」分開（清單不會黏成一串），
 * 段落裡的一般換行只當空白。
 */
function plainSnippet(text: string): string {
  let out = ''
  let pendingBreak = false
  for (const raw of text.split(/\r?\n/)) {
    const line = collapse(plainLine(raw)).trim()
    if (!line) { pendingBreak = out.length > 0; continue }
    if (out) out += pendingBreak || BLOCK_START.test(raw) ? ' · ' : ' '
    out += line
    pendingBreak = false
  }
  return out
}

/** 取 index 前後的片段；頭尾被截掉的地方加「…」。 */
export function snippetAround(content: string, index: number, length: number): string {
  const start = Math.max(0, index - SNIPPET_BEFORE)
  const end = Math.min(content.length, index + length + SNIPPET_AFTER)
  const body = plainSnippet(content.slice(start, end))
  return `${start > 0 ? ELLIPSIS : ''}${body}${end < content.length ? ELLIPSIS : ''}`
}

function countOccurrences(haystack: string, needle: string, first: number): number {
  let count = 0
  for (let index = first; index !== -1; index = haystack.indexOf(needle, index + needle.length)) count += 1
  return count
}

/** 在每篇筆記內文裡找關鍵字；命中次數多的排前面，同分照路徑排。 */
export function findFulltextMatches(articles: readonly FulltextArticle[], query: string, limit = 50): FulltextHit[] {
  const needle = query.trim().toLocaleLowerCase()
  if (!needle) return []
  const hits: FulltextHit[] = []
  for (const { path, article } of articles) {
    if (!isNotePath(path) || !article) continue
    const lowered = article.toLocaleLowerCase()
    const matchIndex = lowered.indexOf(needle)
    if (matchIndex === -1) continue
    const { title, folder } = noteTitleParts(path)
    hits.push({
      path, title, folder, matchIndex,
      count: countOccurrences(lowered, needle, matchIndex),
      snippet: snippetAround(article, matchIndex, needle.length),
    })
  }
  hits.sort((left, right) => (right.count ?? 0) - (left.count ?? 0) || left.path.localeCompare(right.path))
  return hits.slice(0, limit)
}

/** searchKnowledge 的筆記結果轉成清單列，去掉 exclude 裡已有的路徑。 */
export function relatedFulltextHits(candidates: readonly KnowledgeSearchCandidate[], exclude: ReadonlySet<string>): FulltextHit[] {
  const seen = new Set(exclude)
  const hits: FulltextHit[] = []
  for (const candidate of candidates) {
    const path = candidate.locator.filePath
    if (candidate.sourceType !== 'article' || !path || !isNotePath(path) || seen.has(path)) continue
    seen.add(path)
    const { title, folder } = noteTitleParts(path)
    const fragment = candidate.fragments.find(item => item.content.trim())?.content ?? ''
    hits.push({ path, title: candidate.title || title, folder, snippet: plainSnippet(fragment) })
  }
  return hits
}

/** 把文字切成一般段與命中段（不分大小寫），給畫面加高亮用。 */
export function highlightSegments(text: string, query: string): HighlightSegment[] {
  const needle = query.trim().toLocaleLowerCase()
  if (!needle || !text) return text ? [{ text, match: false }] : []
  const lowered = text.toLocaleLowerCase()
  const segments: HighlightSegment[] = []
  let cursor = 0
  for (let index = lowered.indexOf(needle); index !== -1; index = lowered.indexOf(needle, cursor)) {
    if (index > cursor) segments.push({ text: text.slice(cursor, index), match: false })
    segments.push({ text: text.slice(index, index + needle.length), match: true })
    cursor = index + needle.length
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), match: false })
  return segments
}
