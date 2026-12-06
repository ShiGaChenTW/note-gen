// Fork（almanac ALMNC-124）：主題發現的純函式——聚類輸入篩選、相近度退回、提案內容、放棄指紋。
import { describe, expect, it } from 'vitest'
import {
  buildTopicProposals, clusterTopics, contentHash, discoveryCandidates, fallbackTopicName, isTopicProposal,
  matchExistingDomain, parseTopicNames, topicFingerprint, type TopicNote,
} from './topic-discovery'

const t = (key: string, values?: Record<string, string | number>) => `${key}${values ? JSON.stringify(values) : ''}`

function note(path: string, title: string, tags: string[], text: string): TopicNote {
  return { path, title, tags, text, contentHash: contentHash(text) }
}

const coffee = [
  note('K/手沖.md', '手沖咖啡', ['coffee'], '咖啡豆 研磨 水溫 咖啡 沖煮'),
  note('K/濃縮.md', '濃縮咖啡', ['coffee'], '咖啡 萃取 研磨 壓力 咖啡豆'),
  note('K/冷萃.md', '冷萃咖啡', ['coffee'], '咖啡豆 冷水 浸泡 咖啡 研磨'),
]
const lone = note('K/稅務.md', '報稅', ['tax'], '所得 扣除額 申報')

describe('discoveryCandidates', () => {
  const index = [
    { path: 'K/a.md', frontmatter: { type: 'knowledge' }, tags: [] },
    { path: 'K/in-moc.md', frontmatter: { type: 'knowledge' }, tags: [] },
    { path: 'K/fm-domain.md', frontmatter: { type: 'knowledge', domains: ['咖啡'] }, tags: [] },
    { path: 'K/stale-domain.md', frontmatter: { type: 'knowledge', domains: ['已刪除的領域'] }, tags: [] },
    { path: 'D/咖啡 MOC.md', frontmatter: { type: 'knowledge', kind: 'domain' }, tags: [] },
    { path: 'J/2026-12-01.md', frontmatter: { type: 'journal' }, tags: [] },
    { path: 'K/no-fm.md', frontmatter: null, tags: [] },
  ]

  it('只留未歸屬任何領域的知識筆記', () => {
    const paths = discoveryCandidates(index, new Set(['K/in-moc.md']), new Set(['咖啡'])).map(item => item.path)
    expect(paths).toEqual(['K/a.md', 'K/stale-domain.md'])
  })
})

describe('clusterTopics', () => {
  it('沒有向量時用關鍵詞相近度，至少 3 篇才成主題', () => {
    const { mode, clusters } = clusterTopics([...coffee, lone])
    expect(mode).toBe('keyword')
    expect(clusters).toHaveLength(1)
    expect(clusters[0].notes.map(item => item.path).sort()).toEqual(coffee.map(item => item.path).sort())
    expect(clusters[0].keywords[0]).toBe('coffee')
  })

  it('每則都有向量才用向量；缺一則就退回關鍵詞', () => {
    const vectors = new Map<string, number[]>([
      ['K/手沖.md', [1, 0]], ['K/濃縮.md', [0.95, 0.05]], ['K/冷萃.md', [0.9, 0.1]], ['K/稅務.md', [0, 1]],
    ])
    const withVectors = clusterTopics([...coffee, lone], { vectors })
    expect(withVectors.mode).toBe('vector')
    expect(withVectors.clusters).toHaveLength(1)
    expect(withVectors.clusters[0].notes).toHaveLength(3)
    vectors.delete('K/稅務.md')
    expect(clusterTopics([...coffee, lone], { vectors }).mode).toBe('keyword')
  })

  it('兩篇相近不足 3 篇，不產生主題', () => {
    expect(clusterTopics(coffee.slice(0, 2)).clusters).toEqual([])
  })
})

describe('topicFingerprint', () => {
  it('同一批筆記不論順序指紋相同；內容變了指紋就變', () => {
    expect(topicFingerprint([...coffee].reverse())).toBe(topicFingerprint(coffee))
    const edited = [{ ...coffee[0], contentHash: contentHash('改過的內容') }, ...coffee.slice(1)]
    expect(topicFingerprint(edited)).not.toBe(topicFingerprint(coffee))
  })
})

describe('buildTopicProposals', () => {
  const { mode, clusters } = clusterTopics([...coffee, lone])

  it('新增領域：藍圖提案，收錄每篇標題與一句理由', () => {
    const [proposal] = buildTopicProposals({ clusters, mode, domainNames: ['稅務'], names: ['咖啡沖煮'], t, at: 1 })
    expect(isTopicProposal(proposal)).toBe(true)
    expect(proposal).toMatchObject({
      kind: 'blueprint', name: '咖啡沖煮', at: 1,
      discovery: { source: 'topic-discovery', similarity: 'keyword', target: { kind: 'new' }, namedBy: 'llm' },
    })
    expect(proposal.id).toBe(`topic:${topicFingerprint(clusters[0].notes)}`)
    expect(proposal.chapters).toHaveLength(1)
    expect(proposal.chapters[0].notes.map(item => item.title).sort()).toEqual(['冷萃咖啡', '手沖咖啡', '濃縮咖啡'])
    for (const entry of proposal.chapters[0].notes) expect(entry.relation).toMatch(/^reason\.keyword/)
  })

  it('LLM 沒取名時用最常見的關鍵詞命名', () => {
    const [proposal] = buildTopicProposals({ clusters, mode, domainNames: [], t, at: 1 })
    expect(proposal.name).toBe(fallbackTopicName(clusters[0]))
    expect(proposal.discovery.namedBy).toBe('keywords')
  })

  it('主題對得上既有領域時建議收進那個領域', () => {
    const [proposal] = buildTopicProposals({ clusters, mode, domainNames: ['Coffee'], t, at: 1 })
    expect(proposal.discovery.target).toEqual({ kind: 'existing', domainName: 'Coffee' })
    expect(proposal.name).toBe('Coffee')
    expect(proposal.positioning).toContain('positioning.existing')
  })

  it('放棄過的指紋、已在等決定的提案不再出現', () => {
    const fingerprint = topicFingerprint(clusters[0].notes)
    expect(buildTopicProposals({ clusters, mode, domainNames: [], dismissed: new Set([fingerprint]), t, at: 1 })).toEqual([])
    expect(buildTopicProposals({ clusters, mode, domainNames: [], pendingIds: new Set([`topic:${fingerprint}`]), t, at: 1 })).toEqual([])
  })
})

describe('命名與比對', () => {
  it('parseTopicNames 解析 JSON 陣列，壞格式回空陣列', () => {
    expect(parseTopicNames('好的：["咖啡沖煮", ""]', 2)).toEqual(['咖啡沖煮', undefined])
    expect(parseTopicNames('沒有 JSON', 1)).toEqual([])
  })

  it('matchExistingDomain 比對名稱與關鍵詞', () => {
    expect(matchExistingDomain(['coffee', '研磨'], ['Coffee 沖煮'])).toBe('Coffee 沖煮')
    expect(matchExistingDomain(['稅務'], ['咖啡'])).toBeUndefined()
  })
})
