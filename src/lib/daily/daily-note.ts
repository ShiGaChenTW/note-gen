// Daily Note 解析與早晨 / 復盤標記，純函式、無 I/O。
// 移植自外掛原型 notegen-today/entry.js（已移出本 repo），該檔再移植自 command-center_v2；來源以註解標示。
import { TASK_CHECKBOX_RE } from './tasks'

export interface DailyBullet {
  text: string
  lineNo: number
  raw: string
  isTask: boolean
  done: boolean
}

export interface DailyMit extends DailyBullet {
  // 0 = 未標，1 = 🟢，2 = 🟡，3 = 🔴
  priority: number
}

export interface DailyAnchor extends DailyBullet {
  // HH:mm；該行沒有時間時為空字串
  time: string
}

export interface DailyNote {
  tone: string | null
  oneThing: DailyBullet | null
  mits: DailyMit[]
  anchors: DailyAnchor[]
  capture: { total: number, flash: number, read: number, task: number }
  reflection: { filled: boolean, done: string | null }
  morning: boolean
  reviewed: boolean
}

export type StampKind = 'morning' | 'review'

// cockpit/dailyNote.ts:33-166
const EMOJI_RE = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{1F3FB}-\u{1F3FF}]/gu
export function cleanText(s: string): string {
  return s.replace(EMOJI_RE, '')
    .replace(/[\[（(]\s*\w+::[^\]）)]*[\]）)]/g, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ').trim()
}

const BULLET_RE = /^\s*[-*+](?:\s+(.*))?$/
function parseBullet(raw: string, lineNo: number): DailyBullet | null {
  const t = raw.match(TASK_CHECKBOX_RE)
  if (t) return { text: cleanText(t[3].replace(/^\]\s*/, '')), lineNo, raw, isTask: true, done: t[2].toLowerCase() === 'x' }
  const b = raw.match(BULLET_RE)
  if (!b) return null
  return { text: cleanText(b[1] ?? ''), lineNo, raw, isTask: false, done: false }
}

function bulletsAfter(lines: string[], headIdx: number): DailyBullet[] {
  const out: DailyBullet[] = []
  for (let i = headIdx + 1; i < lines.length; i++) {
    const raw = lines[i]
    if (!raw.trim()) { if (out.length) break; continue }
    const b = parseBullet(raw, i)
    if (!b) break
    out.push(b)
  }
  return out
}

function findLine(lines: string[], re: RegExp, from = 0, to = lines.length): number {
  for (let i = from; i < to; i++) if (re.test(lines[i])) return i
  return -1
}

function sectionRange(lines: string[], headRe: RegExp): [number, number] | null {
  const start = findLine(lines, headRe)
  if (start < 0) return null
  let end = lines.length
  for (let i = start + 1; i < lines.length; i++) if (/^#{1,2}\s/.test(lines[i]) || /^---\s*$/.test(lines[i])) { end = i; break }
  return [start, end]
}

function priorityOf(raw: string): number {
  if (raw.includes('\u{1F534}')) return 3
  if (raw.includes('\u{1F7E1}')) return 2
  if (raw.includes('\u{1F7E2}')) return 1
  return 0
}

// dailyOps.ts:20 hasMarker：`morning:: done` / `reviewed:: done`
const hasMarker = (md: string, key: string) => new RegExp(`^${key}::\\s*done\\s*$`, 'm').test(md)

export function parseDailyNote(md: string): DailyNote {
  const lines = md.split('\n').map(l => l.replace(/\r$/, ''))
  return {
    tone: parseTone(lines),
    oneThing: parseOneThing(lines),
    mits: parseMits(lines),
    anchors: parseAnchors(lines),
    capture: parseCapture(lines),
    reflection: parseReflection(lines),
    morning: hasMarker(md, 'morning'),
    reviewed: hasMarker(md, 'reviewed'),
  }
}

function parseTone(lines: string[]): string | null {
  const toneIdx = findLine(lines, /一句話定調/)
  if (toneIdx < 0) return null
  const after = lines[toneIdx].split(/→|->/).slice(1).join('→')
  return cleanText(after.replace(/^>\s*/, '')) || null
}

function parseOneThing(lines: string[]): DailyBullet | null {
  const oneIdx = findLine(lines, /唯一要務|The ONE Thing/i)
  return oneIdx >= 0 ? bulletsAfter(lines, oneIdx).find(b => b.text) ?? null : null
}

function parseMits(lines: string[]): DailyMit[] {
  const mitIdx = findLine(lines, /三件\s*MIT/i)
  if (mitIdx < 0) return []
  return bulletsAfter(lines, mitIdx).filter(b => b.text).map(b => ({ ...b, priority: priorityOf(b.raw) }))
}

function parseAnchors(lines: string[]): DailyAnchor[] {
  const anchorIdx = findLine(lines, /錨點時段/)
  if (anchorIdx < 0) return []
  return bulletsAfter(lines, anchorIdx).filter(b => b.text).map(b => {
    const m = b.text.match(/^(\d{1,2}):(\d{2})\s*(?:[-–~]\s*\d{1,2}:\d{2})?\s*(.*)$/)
    if (!m) return { ...b, time: '' }
    return { ...b, time: `${m[1].padStart(2, '0')}:${m[2]}`, text: m[3].trim() || b.text }
  })
}

function parseCapture(lines: string[]): DailyNote['capture'] {
  const capture = { total: 0, flash: 0, read: 0, task: 0 }
  const cap = sectionRange(lines, /^##\s.*捕捉軌/)
  if (cap) for (let i = cap[0] + 1; i < cap[1]; i++) {
    const raw = lines[i]
    if (/^\s*>/.test(raw)) continue
    const b = parseBullet(raw, i)
    if (!b || !b.text) continue
    capture.total++
    if (b.isTask) capture.task++
    if (/#閃/.test(raw)) capture.flash++
    if (/#讀/.test(raw)) capture.read++
  }
  return capture
}

function parseReflection(lines: string[]): DailyNote['reflection'] {
  const reflection: DailyNote['reflection'] = { filled: false, done: null }
  const ref = sectionRange(lines, /^##\s.*沉澱/)
  if (ref) for (let i = ref[0] + 1; i < ref[1]; i++) {
    const m = lines[i].match(/^\s*[-*]\s*\*\*(.+?)\*\*.*?[：:]\s*(.*)$/)
    if (!m) continue
    const val = cleanText(m[2])
    if (!val) continue
    reflection.filled = true
    if (/今天真正完成/.test(m[1])) reflection.done = val
  }
  return reflection
}

/**
 * dailyOps.ts:53-77 markDailyDone：在筆記結尾寫入 `morning:: done` / `reviewed:: done`。
 * 已有標記時回傳 `changed: false` 與原內容。今日筆記不存在要拒絕、不自建空檔，由呼叫端（I/O 層）負責。
 */
export function stamp(content: string, kind: StampKind): { changed: boolean, key: string, content: string } {
  const key = kind === 'morning' ? 'morning' : 'reviewed'
  if (hasMarker(content, key)) return { changed: false, key, content }
  const eol = content.includes('\r\n') ? '\r\n' : '\n'
  return { changed: true, key, content: `${content.replace(/\s*$/, '')}${eol}${key}:: done${eol}` }
}

/** Fork（almanac ALMNC-111.4）：日誌頁焦點面板要改的那一格：唯一要務，或三件 MIT 的第 index 件（0 起算）。 */
export type FocusSlot = { kind: 'oneThing' } | { kind: 'mit', index: number }

const ONE_THING_RE = /唯一要務|The ONE Thing/i
const MIT_RE = /三件\s*MIT/i
const BULLET_PREFIX_RE = /^(\s*[-*+](?:\s+\[[^\]]\])?)\s*((?:[\u{1F534}\u{1F7E1}\u{1F7E2}]\u{FE0F}?\s*)?)(.*)$/u
const MARKER_LINE_RE = /^\w+::\s*done\s*$/

/** 換掉一行條列的文字；清單符號、勾選框與 🔴🟡🟢 優先序照舊。text 為空時只留前綴（解析時當成沒填）。 */
function replaceBulletText(raw: string, text: string): string {
  const m = raw.match(BULLET_PREFIX_RE)
  if (!m) return `- [ ] ${text}`
  const prefix = m[1]
  const priority = m[2].trim()
  const rest = [priority, text].filter(Boolean).join(' ')
  return rest ? `${prefix} ${rest}` : `${prefix} `
}

/** 空的佔位條列（`- `）填上新內容時改成任務行，才看得到完成狀態；本來就是任務行的照舊。 */
function fillPlaceholder(raw: string, text: string): string {
  if (TASK_CHECKBOX_RE.test(raw)) return replaceBulletText(raw, text)
  const indent = raw.match(/^\s*/)?.[0] ?? ''
  return `${indent}- [ ] ${text}`
}

/**
 * Fork（almanac ALMNC-111.4）：設定今日筆記的唯一要務或三件 MIT 的一件。格式和解析（parseDailyNote）同一套：
 * 含「唯一要務」／「三件 MIT」的那一行底下的條列。已有的那一項只換文字（勾選狀態、優先序不動）；
 * 沒有時先填空的佔位條列，再不然接在條列最後，新項目寫成 `- [ ] 文字`；
 * 筆記裡沒有那個標題時，在檔尾（`morning:: done` 這類標記之前）補 `### 唯一要務`／`### 三件 MIT`。
 * 文字沒變時回傳原內容；其他行逐字不變，換行符沿用原檔。
 */
export function setFocusItem(content: string, slot: FocusSlot, text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  const eol = content.includes('\r\n') ? '\r\n' : '\n'
  const lines = content.split(/\r?\n/)
  const head = findLine(lines, slot.kind === 'oneThing' ? ONE_THING_RE : MIT_RE)

  if (head < 0) {
    if (!clean) return content
    let at = lines.length
    while (at > 0 && (lines[at - 1].trim() === '' || MARKER_LINE_RE.test(lines[at - 1]))) at--
    const block = [slot.kind === 'oneThing' ? '### 唯一要務' : '### 三件 MIT', `- [ ] ${clean}`]
    const before = at > 0 ? [''] : []
    const after = at < lines.length && lines[at].trim() !== '' ? [''] : []
    lines.splice(at, 0, ...before, ...block, ...after)
    return lines.join(eol)
  }

  const bullets = bulletsAfter(lines, head)
  const filled = bullets.filter(bullet => bullet.text)
  const target = slot.kind === 'oneThing' ? filled[0] : filled[slot.index]
  if (target) {
    if (target.text === clean) return content
    lines[target.lineNo] = replaceBulletText(target.raw, clean)
    return lines.join(eol)
  }
  if (!clean) return content
  const placeholder = bullets.find(bullet => !bullet.text)
  if (placeholder) {
    lines[placeholder.lineNo] = fillPlaceholder(placeholder.raw, clean)
    return lines.join(eol)
  }
  const last = bullets.length > 0 ? bullets[bullets.length - 1].lineNo : head
  lines.splice(last + 1, 0, `- [ ] ${clean}`)
  return lines.join(eol)
}
