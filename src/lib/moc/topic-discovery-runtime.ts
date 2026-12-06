// Fork（almanac ALMNC-124）：主題發現的掃描入口（⌘K 手動觸發、排程掃描都呼叫這裡）。
// 讀筆記庫索引與 MOC 找出未歸屬的知識筆記 → 讀內文算 hash → 向量（嵌入模型可用時）或關鍵詞聚類 → LLM 命名（失敗用關鍵詞）
// → 放進工作台的領域藍圖提案。只產生提案：不建 Wiki/ 資料夾、不寫任何筆記；接受後才由工作台寫入 MOC（操作紀錄可復原）。
import { createTranslator, type AbstractIntlMessages } from 'next-intl'
import { DEFAULT_LOCALE, LANGUAGE_STORAGE_KEY, loadMessagesWithFallback, normalizeLocale } from '@/i18n/config'
import { useBlueprintStore } from '@/lib/commander/blueprint-store'
import { buildLinkLookup, resolveWikilinkTargetWithLookup } from '@/lib/vault-index/links'
import useSettingStore from '@/stores/setting'
import useVaultIndexStore, { waitForVaultIndexSettled } from '@/stores/vault-index'
import { membershipsFromMocs } from './membership'
import { parseMoc } from './parse'
import {
  buildTopicProposals, clusterTopics, contentHash, discoveryCandidates, isTopicProposal, noteTitleOf,
  parseTopicNames, topicNamingPrompt, type SimilarityMode, type TopicNote, type TopicProposal,
} from './topic-discovery'
import { useTopicDiscoveryStore } from './topic-discovery-store'

/** 一次最多看幾則未歸屬筆記（避免一次送太多嵌入請求）。 */
const MAX_NOTES = 300
/** 送去算向量的內文長度上限。 */
const EMBED_CHARS = 2000

export interface TopicScanResult {
  /** 這次新放上工作台的提案。 */
  proposals: TopicProposal[]
  mode: SimilarityMode
  /** 看了幾則未歸屬筆記。 */
  scanned: number
}

async function translator() {
  let locale = DEFAULT_LOCALE
  let messages: AbstractIntlMessages = {}
  try {
    locale = normalizeLocale(typeof window === 'undefined' ? null : localStorage.getItem(LANGUAGE_STORAGE_KEY))
    messages = await loadMessagesWithFallback(locale)
  } catch (error) {
    console.warn('[topic-discovery] messages unavailable', error)
  }
  return createTranslator({ locale, messages, namespace: 'topicDiscovery' }) as unknown as (key: string, values?: Record<string, string | number>) => string
}

function stripFrontmatter(raw: string): string {
  return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')
}

async function embed(notes: readonly TopicNote[]): Promise<Map<string, number[]> | undefined> {
  try {
    const { getEmbeddingModelInfo, fetchEmbeddings } = await import('@/lib/ai/embedding')
    if (!await getEmbeddingModelInfo()) return undefined
    const vectors = await fetchEmbeddings(notes.map(note => `${note.title}\n${note.tags.join(' ')}\n${note.text}`.slice(0, EMBED_CHARS)))
    if (vectors.length !== notes.length || vectors.some(vector => !vector?.length)) return undefined
    return new Map(notes.map((note, index) => [note.path, vectors[index]!]))
  } catch (error) {
    console.warn('[topic-discovery] embeddings unavailable, falling back to keywords:', error)
    return undefined
  }
}

async function nameTopics(prompt: string, count: number): Promise<(string | undefined)[]> {
  try {
    const { askCollectModel } = await import('@/lib/collect/ai')
    return parseTopicNames(await askCollectModel(prompt, undefined, { silent: true }), count)
  } catch (error) {
    console.warn('[topic-discovery] naming failed, using keywords:', error)
    return []
  }
}

/** 掃描一次，把新提案放上工作台（同一個筆記庫）。 */
export async function scanTopicProposals(): Promise<TopicScanResult> {
  const workspace = useSettingStore.getState().workspacePath
  // 啟動後索引還在掃時就按了 ⌘K（CI 較慢時一定會遇到）：先等索引掃完，不直接回報失敗。
  await waitForVaultIndexSettled()
  const index = useVaultIndexStore.getState()
  if (index.status !== 'ready') throw new Error('Vault index is not ready')
  const [{ createMocIo }, { readNote }, { listDomains }] = await Promise.all([
    import('./runtime'), import('@/lib/daily/note-io'), import('@/db/v3-domains'),
  ])
  const [files, rows] = await Promise.all([createMocIo().listMocFiles(), listDomains()])
  const mocs = files.map(file => parseMoc(file.raw, file.path)).filter(moc => moc.isMoc)
  const links = buildLinkLookup([...index.notes.keys()])
  const { byNote } = membershipsFromMocs(mocs, (target, path) => resolveWikilinkTargetWithLookup(target, links, path ?? ''))
  const domainNames = [...new Set([...mocs.map(moc => moc.name.trim()), ...rows.map(row => row.name.trim())].filter(Boolean))]
  const domainRefs = new Set([...domainNames, ...rows.map(row => row.id)])
  const candidates = discoveryCandidates(index.notes.values(), new Set(byNote.keys()), domainRefs).slice(0, MAX_NOTES)

  const notes: TopicNote[] = []
  for (const candidate of candidates) {
    const raw = await readNote(candidate.path).catch(() => null)
    if (raw === null) continue
    const text = stripFrontmatter(raw)
    notes.push({ path: candidate.path, title: noteTitleOf(candidate), tags: candidate.tags.map(tag => tag.replace(/^#/, '')), text, contentHash: contentHash(raw) })
  }

  const { mode, clusters } = clusterTopics(notes, { vectors: notes.length >= 3 ? await embed(notes) : undefined })
  const names = clusters.length ? await nameTopics(topicNamingPrompt(clusters), clusters.length) : []
  const pending = (useBlueprintStore.getState().byWorkspace[workspace] ?? []).filter(isTopicProposal)
  const discovery = useTopicDiscoveryStore.getState()
  const proposals = buildTopicProposals({
    clusters, mode, domainNames, names, t: await translator(), at: Date.now(),
    dismissed: new Set(discovery.dismissed[workspace] ?? []),
    pendingIds: new Set(pending.map(proposal => proposal.id)),
  })
  // 掃描途中換了筆記庫：結果不屬於現在的筆記庫，丟掉。
  if (useSettingStore.getState().workspacePath !== workspace) throw new Error('Workspace changed during topic scan')
  for (const proposal of proposals) useBlueprintStore.getState().put(workspace, proposal)
  discovery.markScanned(workspace, Date.now())
  return { proposals, mode, scanned: notes.length }
}

/**
 * 收進既有領域的主題提案被接受：每篇收進那個領域的 MOC（尚未分章），記成同一批 moc.entry.add 操作（7 天內可復原）。
 * 回傳那個 MOC 的路徑（活動紀錄用）。
 */
export async function acceptTopicIntoDomain(proposal: TopicProposal, ops?: import('@/lib/ops/types').OpContext): Promise<string | undefined> {
  if (proposal.discovery.target.kind !== 'existing') throw new Error('Topic proposal does not target an existing domain')
  const { assignNoteToDomains } = await import('./runtime')
  const domain = proposal.discovery.target.domainName
  let mocPath: string | undefined
  for (const chapter of proposal.chapters) {
    for (const note of chapter.notes) {
      const result = await assignNoteToDomains(note.path, [domain], ops ? { ops } : {})
      mocPath ??= result?.added[0]?.mocPath
    }
  }
  return mocPath
}

/** 放棄主題提案：記下指紋（同一批筆記、內容沒變就不再提）。回傳復原函式。 */
export function dismissTopicProposal(workspace: string, proposal: TopicProposal): () => void {
  const store = useTopicDiscoveryStore.getState()
  store.dismiss(workspace, proposal.discovery.fingerprint)
  return () => useTopicDiscoveryStore.getState().undismiss(workspace, proposal.discovery.fingerprint)
}

let running: Promise<TopicScanResult | null> | null = null

/** ⌘K 與排程共用：掃描並用提示告訴 Scott 結果（同時只跑一次）。quiet＝排程掃描沒找到時不提示。 */
export function runTopicScan(options: { quiet?: boolean } = {}): Promise<TopicScanResult | null> {
  running ??= (async () => {
    const [{ toast }, t] = await Promise.all([import('sonner'), translator()])
    const id = options.quiet ? undefined : toast.loading(t('scan.running'))
    try {
      const result = await scanTopicProposals()
      const description = result.mode === 'keyword' && result.scanned >= 3 ? t('scan.keywordMode') : undefined
      if (result.proposals.length) toast.success(t('scan.found', { count: result.proposals.length }), { id, description })
      else if (!options.quiet) toast.message(t('scan.none', { scanned: result.scanned }), { id, description })
      return result
    } catch (error) {
      if (options.quiet) console.warn('[topic-discovery] scheduled scan failed:', error)
      else toast.error(t('scan.failed', { error: error instanceof Error ? error.message : String(error) }), { id })
      return null
    } finally {
      running = null
    }
  })()
  return running
}
