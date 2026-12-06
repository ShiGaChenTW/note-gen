// Fork（almanac ALMNC-124）：找出「反覆出現、卻沒歸進任何領域」的主題，產生工作台提案（取代 LLM Wiki 的自動發現）。
// 純函式、無 I/O：篩選未歸屬筆記 → 算相近度（向量或關鍵詞）→ 聚成主題（至少 3 篇）→ 組成提案。
// 提案沿用研究圖／指揮官的「成立領域」藍圖格式（BlueprintProposal），只多一個 discovery 欄位；接受前不寫任何檔。
import type { BlueprintProposal } from '@/lib/commander/blueprint'

export const TOPIC_MIN_NOTES = 3
/** 向量 cosine 相近度門檻。 */
export const VECTOR_THRESHOLD = 0.78
/** 關鍵詞 Jaccard 相近度門檻（向量不可用時）。 */
export const KEYWORD_THRESHOLD = 0.2
export const TOPIC_ID_PREFIX = 'topic:'

export type SimilarityMode = 'vector' | 'keyword'

/** 索引裡的一則筆記（frontmatter＋標籤）。 */
export interface DiscoveryIndexNote {
  path: string
  frontmatter: Record<string, unknown> | null
  tags: readonly string[]
}

/** 掃描用的筆記：未歸屬的知識筆記，帶內文與內容 hash。 */
export interface TopicNote {
  path: string
  title: string
  tags: readonly string[]
  text: string
  contentHash: string
}

export interface TopicCluster {
  notes: TopicNote[]
  /** 這群最常見的關鍵詞（多→少）。 */
  keywords: string[]
}

export interface TopicDiscoveryMeta {
  source: 'topic-discovery'
  /** 這批筆記（路徑＋內容 hash）的指紋；放棄過的指紋不再提，內容變了指紋就會變。 */
  fingerprint: string
  similarity: SimilarityMode
  target: { kind: 'new' } | { kind: 'existing', domainName: string }
  keywords: string[]
  namedBy: 'llm' | 'keywords'
}

export type TopicProposal = BlueprintProposal & { discovery: TopicDiscoveryMeta }

type Translate = (key: string, values?: Record<string, string | number>) => string

function strings(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((entry): entry is string => typeof entry === 'string' && entry.trim() !== '').map(entry => entry.trim())
  if (typeof value === 'string' && value.trim()) return [value.trim()]
  return []
}

export function noteTitleOf(note: Pick<DiscoveryIndexNote, 'path' | 'frontmatter'>): string {
  const title = note.frontmatter?.title
  if (typeof title === 'string' && title.trim()) return title.trim()
  return (note.path.split('/').pop() ?? note.path).replace(/\.md$/i, '')
}

/**
 * 聚類的輸入：知識筆記（frontmatter type: knowledge，不是 MOC 本身）、不在任何 MOC 正式收錄裡、
 * frontmatter 也沒有指到現存領域的。assigned＝MOC 正式收錄的筆記路徑；domainNames＝現存領域名稱（含舊 dom_ id）。
 */
export function discoveryCandidates(
  notes: Iterable<DiscoveryIndexNote>,
  assigned: ReadonlySet<string>,
  domainNames: ReadonlySet<string> = new Set(),
): DiscoveryIndexNote[] {
  const out: DiscoveryIndexNote[] = []
  for (const note of notes) {
    const fm = note.frontmatter
    if (!fm || fm.type !== 'knowledge') continue
    if (typeof fm.kind === 'string' && fm.kind.trim().toLowerCase() === 'domain') continue
    if (assigned.has(note.path)) continue
    if (strings(fm.domains).some(ref => domainNames.has(ref))) continue
    out.push(note)
  }
  return out
}

/** FNV-1a 32 位元，十六進位。內容 hash 與指紋都用它（不求密碼學強度，只求內容變了就不同）。 */
export function contentHash(text: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

/** 同一批筆記（不論順序）＋各自內容 → 同一個指紋。 */
export function topicFingerprint(notes: readonly Pick<TopicNote, 'path' | 'contentHash'>[]): string {
  return contentHash(notes.map(note => `${note.path}:${note.contentHash}`).sort().join('|'))
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'not', 'but', 'you', 'your', 'can', 'will', 'has', 'have', 'into', 'about', 'how', 'what', 'why',
  'md', 'http', 'https', 'www', 'com', 'type', 'knowledge', 'title', 'tags', 'domains', 'summary',
  '我們', '這個', '那個', '一個', '可以', '因為', '所以', '如果', '還是', '就是', '沒有', '什麼', '自己', '時候', '已經', '不是', '以及', '或是', '的是',
])

/** 詞：英數整詞（≥3 字母）；中文取相鄰兩字。 */
export function tokenize(value: string): string[] {
  const words = value.toLowerCase().match(/[\p{Script=Han}]+|[\p{L}\p{N}]+/gu) ?? []
  const out: string[] = []
  for (const word of words) {
    if (/\p{Script=Han}/u.test(word)) {
      const chars = Array.from(word)
      if (chars.length < 2) continue
      for (let index = 0; index < chars.length - 1; index++) {
        const pair = chars[index] + chars[index + 1]
        if (!STOPWORDS.has(pair)) out.push(pair)
      }
    } else if (word.length >= 3 && !/^\d+$/.test(word) && !STOPWORDS.has(word)) {
      out.push(word)
    }
  }
  return out
}

/** 一則筆記的關鍵詞：標籤、標題的權重較高，內文取出現最多的。 */
export function noteKeywords(note: Pick<TopicNote, 'title' | 'tags' | 'text'>, limit = 12): string[] {
  const counts = new Map<string, number>()
  const add = (term: string, weight: number) => counts.set(term, (counts.get(term) ?? 0) + weight)
  for (const tag of note.tags) {
    const clean = tag.replace(/^#/, '').trim().toLowerCase()
    if (clean) add(clean, 4)
    for (const term of tokenize(clean)) if (term !== clean) add(term, 2)
  }
  for (const term of tokenize(note.title)) add(term, 3)
  for (const term of tokenize(note.text)) add(term, 1)
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([term]) => term)
}

export function jaccard(left: readonly string[], right: readonly string[]): number {
  const a = new Set(left)
  const b = new Set(right)
  if (!a.size || !b.size) return 0
  let shared = 0
  for (const term of a) if (b.has(term)) shared++
  return shared / (a.size + b.size - shared)
}

export function cosine(left: readonly number[], right: readonly number[]): number {
  if (!left.length || left.length !== right.length) return 0
  let dot = 0
  let normLeft = 0
  let normRight = 0
  for (let index = 0; index < left.length; index++) {
    dot += left[index] * right[index]
    normLeft += left[index] * left[index]
    normRight += right[index] * right[index]
  }
  return normLeft && normRight ? dot / Math.sqrt(normLeft * normRight) : 0
}

export interface ClusterOptions {
  /** 每則筆記的向量（路徑 → 向量）；沒給或缺任何一則就退回關鍵詞相近度。 */
  vectors?: ReadonlyMap<string, readonly number[]>
  threshold?: number
  minSize?: number
}

/** 相近度用哪一種：每則筆記都有向量才用向量。 */
export function similarityMode(notes: readonly Pick<TopicNote, 'path'>[], vectors?: ReadonlyMap<string, readonly number[]>): SimilarityMode {
  return vectors && notes.length > 0 && notes.every(note => (vectors.get(note.path)?.length ?? 0) > 0) ? 'vector' : 'keyword'
}

/** 群的關鍵詞：在群裡最多筆記出現的詞（同票時看總權重順序）。 */
export function clusterKeywords(notes: readonly Pick<TopicNote, 'title' | 'tags' | 'text'>[], limit = 5): string[] {
  const counts = new Map<string, number>()
  for (const note of notes) for (const term of new Set(noteKeywords(note))) counts.set(term, (counts.get(term) ?? 0) + 1)
  return [...counts].filter(([, count]) => count >= 2 || notes.length < 2)
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length || a[0].localeCompare(b[0]))
    .slice(0, limit).map(([term]) => term)
}

/**
 * 把相近的筆記聚成主題（相近度過門檻就連在一起，連通的算同一群）；少於 minSize 篇的群不算主題。
 * 大群在前；群內依標題排序，結果穩定。
 */
export function clusterTopics(notes: readonly TopicNote[], options: ClusterOptions = {}): { mode: SimilarityMode, clusters: TopicCluster[] } {
  const mode = similarityMode(notes, options.vectors)
  const threshold = options.threshold ?? (mode === 'vector' ? VECTOR_THRESHOLD : KEYWORD_THRESHOLD)
  const minSize = options.minSize ?? TOPIC_MIN_NOTES
  const parent = notes.map((_, index) => index)
  const find = (index: number): number => {
    while (parent[index] !== index) {
      parent[index] = parent[parent[index]]
      index = parent[index]
    }
    return index
  }
  const keywords = notes.map(note => noteKeywords(note))
  for (let left = 0; left < notes.length; left++) {
    for (let right = left + 1; right < notes.length; right++) {
      const score = mode === 'vector'
        ? cosine(options.vectors!.get(notes[left].path)!, options.vectors!.get(notes[right].path)!)
        : jaccard(keywords[left], keywords[right])
      if (score >= threshold) parent[find(right)] = find(left)
    }
  }
  const groups = new Map<number, TopicNote[]>()
  notes.forEach((note, index) => {
    const root = find(index)
    groups.set(root, [...(groups.get(root) ?? []), note])
  })
  const clusters = [...groups.values()]
    .filter(group => group.length >= minSize)
    .map(group => {
      const sorted = [...group].sort((a, b) => a.title.localeCompare(b.title) || a.path.localeCompare(b.path))
      return { notes: sorted, keywords: clusterKeywords(sorted) }
    })
    .sort((a, b) => b.notes.length - a.notes.length || (a.notes[0]?.title ?? '').localeCompare(b.notes[0]?.title ?? ''))
  return { mode, clusters }
}

function normalizeName(value: string): string {
  return value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
}

/** 主題的關鍵詞和既有領域名稱對得上（名稱含關鍵詞、或關鍵詞含名稱）就建議收進那個領域。 */
export function matchExistingDomain(keywords: readonly string[], domainNames: readonly string[]): string | undefined {
  const top = keywords.slice(0, 3).map(normalizeName).filter(Boolean)
  for (const name of domainNames) {
    const normalized = normalizeName(name)
    if (!normalized) continue
    if (top.some(term => normalized === term || (term.length >= 2 && normalized.includes(term)) || (normalized.length >= 2 && term.includes(normalized)))) return name
  }
  return undefined
}

/** LLM 命名失敗時：用最常見的關鍵詞命名。 */
export function fallbackTopicName(cluster: Pick<TopicCluster, 'keywords' | 'notes'>): string {
  return cluster.keywords[0] ?? cluster.notes[0]?.title ?? ''
}

/** 每篇一句理由：和這群共有的關鍵詞。 */
export function noteReason(note: TopicNote, cluster: Pick<TopicCluster, 'keywords'>, mode: SimilarityMode, t: Translate): string {
  const own = new Set(noteKeywords(note))
  const shared = cluster.keywords.filter(term => own.has(term)).slice(0, 3)
  if (!shared.length) return t(mode === 'vector' ? 'reason.vectorOnly' : 'reason.keywordOnly')
  return t(mode === 'vector' ? 'reason.vector' : 'reason.keyword', { keywords: shared.join('、') })
}

export interface BuildTopicProposalsInput {
  clusters: readonly TopicCluster[]
  mode: SimilarityMode
  /** 既有領域名稱（主題對得上就建議收進去）。 */
  domainNames: readonly string[]
  /** 放棄過的指紋。 */
  dismissed?: ReadonlySet<string>
  /** 已經在工作台上等決定的提案 id（不重複放）。 */
  pendingIds?: ReadonlySet<string>
  /** LLM 取的名字（依 clusters 順序；空字串或沒給＝用關鍵詞命名）。 */
  names?: readonly (string | undefined)[]
  /** topicDiscovery 命名空間的翻譯。 */
  t: Translate
  at: number
}

/** 主題 → 工作台提案。放棄過（同一批筆記、內容沒變）或已經在等決定的不出現。 */
export function buildTopicProposals(input: BuildTopicProposalsInput): TopicProposal[] {
  const proposals: TopicProposal[] = []
  input.clusters.forEach((cluster, index) => {
    if (cluster.notes.length < TOPIC_MIN_NOTES) return
    const fingerprint = topicFingerprint(cluster.notes)
    const id = `${TOPIC_ID_PREFIX}${fingerprint}`
    if (input.dismissed?.has(fingerprint) || input.pendingIds?.has(id)) return
    const llmName = input.names?.[index]?.trim()
    const name = llmName || fallbackTopicName(cluster)
    if (!name) return
    const existing = matchExistingDomain([name, ...cluster.keywords], input.domainNames)
    const domainName = existing ?? name
    const positioning = existing
      ? input.t('positioning.existing', { domain: existing, count: cluster.notes.length })
      : input.t('positioning.new', { domain: name, count: cluster.notes.length })
    proposals.push({
      kind: 'blueprint',
      id,
      name: domainName,
      positioning,
      at: input.at,
      chapters: [{
        id: '1',
        question: input.t('chapter', { domain: domainName }),
        notes: cluster.notes.map(note => ({ path: note.path, title: note.title, relation: noteReason(note, cluster, input.mode, input.t) })),
      }],
      discovery: {
        source: 'topic-discovery',
        fingerprint,
        similarity: input.mode,
        target: existing ? { kind: 'existing', domainName: existing } : { kind: 'new' },
        keywords: cluster.keywords,
        namedBy: llmName ? 'llm' : 'keywords',
      },
    })
  })
  return proposals
}

export function isTopicProposal(proposal: BlueprintProposal): proposal is TopicProposal {
  return (proposal as Partial<TopicProposal>).discovery?.source === 'topic-discovery'
}

/** 命名的提示詞：每群列出標題與關鍵詞，要模型回 JSON 字串陣列。 */
export function topicNamingPrompt(clusters: readonly TopicCluster[]): string {
  const lines = clusters.map((cluster, index) => `${index + 1}. ${cluster.notes.map(note => note.title).join('、')}（關鍵詞：${cluster.keywords.join('、')}）`)
  return [
    '以下每一組是筆記庫裡語意相近、尚未歸入任何領域的筆記。替每一組取一個簡短的領域名稱（2–8 個字，繁體中文或原文專有名詞）。',
    '只回一個 JSON 字串陣列，順序和組別一致，例如 ["機器學習","咖啡沖煮"]。',
    '',
    ...lines,
  ].join('\n')
}

/** 解析模型回覆；格式不對回傳空陣列（全部改用關鍵詞命名）。 */
export function parseTopicNames(raw: string, count: number): (string | undefined)[] {
  const match = raw.match(/\[[\s\S]*\]/)
  if (!match) return []
  try {
    const parsed = JSON.parse(match[0]) as unknown
    if (!Array.isArray(parsed)) return []
    return Array.from({ length: count }, (_, index) => {
      const value = parsed[index]
      return typeof value === 'string' && value.trim() ? value.replace(/[\r\n]+/g, ' ').trim().slice(0, 40) : undefined
    })
  } catch {
    return []
  }
}
