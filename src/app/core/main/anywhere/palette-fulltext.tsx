'use client'

// Fork（almanac ALMNC-111.1）：指令面板的「搜尋內文」模式（取代 classic 側欄搜尋，Classic #1）。
// 內文符合：讀整個筆記庫的筆記內文（useArticleStore.loadAllArticle，同 classic 側欄搜尋），逐篇找關鍵字；
// 相關內容：searchKnowledge（只查筆記），去掉已在內文符合裡的。兩組都顯示標題、資料夾與命中片段，關鍵字高亮。
// 進入模式時才讀內文；一般 ⌘K 找指令不會讀整個筆記庫。
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { FileText, TextSearch } from 'lucide-react'
import { CommandGroup, CommandItem } from '@/components/ui/command'
import { searchKnowledge } from '@/lib/knowledge-search'
import {
  findFulltextMatches, highlightSegments, relatedFulltextHits, type FulltextHit,
} from '@/lib/anywhere/fulltext-search'
import useArticleStore from '@/stores/article'

export const FULLTEXT_PREFIX = 'fulltext:'
export const FULLTEXT_RELATED_PREFIX = 'fulltext-related:'
/** 一般模式裡「在內文中搜尋」那一列的 cmdk value */
export const FULLTEXT_ENTER_VALUE = 'fulltext-enter'
/** 內文搜尋找不到時「回一般搜尋」那一列的 cmdk value */
export const FULLTEXT_EXIT_VALUE = 'fulltext-exit'

const QUERY_DELAY = 150
const RELATED_DELAY = 500
const RELATED_LIMIT = 20

export interface PaletteFulltextState {
  exact: FulltextHit[]
  related: FulltextHit[]
  /** 內文還在讀，或相關內容還在查 */
  loading: boolean
  /** 實際拿去搜尋的字串（debounce 過、去頭尾空白） */
  searched: string
  /** 筆記內文讀完了（內文符合的結果已定） */
  exactReady: boolean
}

/** active 時讀筆記內文並搜尋 query；不 active 時什麼都不做、回傳空結果。 */
export function usePaletteFulltext(active: boolean, query: string): PaletteFulltextState {
  const allArticle = useArticleStore(state => state.allArticle)
  const [articlesLoading, setArticlesLoading] = useState(false)
  const [searched, setSearched] = useState('')
  const [related, setRelated] = useState<FulltextHit[]>([])
  const [relatedLoading, setRelatedLoading] = useState(false)
  const requestRef = useRef(0)

  useEffect(() => {
    if (!active) return
    let alive = true
    setArticlesLoading(true)
    void useArticleStore.getState().loadAllArticle()
      .catch(error => console.error('Failed to load notes for full-text search:', error))
      .finally(() => { if (alive) setArticlesLoading(false) })
    return () => { alive = false }
  }, [active])

  useEffect(() => {
    if (!active) { setSearched(''); return }
    const timer = window.setTimeout(() => setSearched(query.trim()), QUERY_DELAY)
    return () => window.clearTimeout(timer)
  }, [active, query])

  const exact = useMemo(() => (active ? findFulltextMatches(allArticle, searched) : []), [active, allArticle, searched])

  useEffect(() => {
    const requestId = ++requestRef.current
    setRelated([])
    if (!active || !searched) { setRelatedLoading(false); return }
    setRelatedLoading(true)
    const timer = window.setTimeout(() => {
      searchKnowledge(searched, { limit: RELATED_LIMIT, sourceTypes: ['article'], sourceMode: 'only' })
        .then(candidates => { if (requestId === requestRef.current) setRelated(relatedFulltextHits(candidates, new Set())) })
        .catch(error => {
          console.error('Palette related search failed:', error)
          if (requestId === requestRef.current) setRelated([])
        })
        .finally(() => { if (requestId === requestRef.current) setRelatedLoading(false) })
    }, RELATED_DELAY)
    return () => window.clearTimeout(timer)
  }, [active, searched])

  const exactPaths = useMemo(() => new Set(exact.map(hit => hit.path)), [exact])
  const dedupedRelated = useMemo(() => related.filter(hit => !exactPaths.has(hit.path)), [related, exactPaths])
  return { exact, related: dedupedRelated, loading: articlesLoading || relatedLoading, searched, exactReady: !articlesLoading }
}

function Highlighted({ text, query }: { text: string, query: string }) {
  return (
    <>
      {highlightSegments(text, query).map((segment, index) => (segment.match
        ? <mark key={index} className="rounded-sm bg-hover px-0.5 font-medium text-ink">{segment.text}</mark>
        : <span key={index}>{segment.text}</span>))}
    </>
  )
}

function HitItem({ hit, value, query, onSelect }: { hit: FulltextHit, value: string, query: string, onSelect: () => void }) {
  return (
    <CommandItem
      value={value}
      onSelect={onSelect}
      data-fulltext-hit={hit.path}
      className="flex-wrap v3:in-data-[slot=dialog-content]:h-auto v3:in-data-[slot=dialog-content]:min-h-8 v3:in-data-[slot=dialog-content]:py-1.5"
    >
      <FileText aria-hidden className="text-muted-ink" />
      <span className="min-w-0 truncate">{hit.title}</span>
      {hit.folder ? <span className="min-w-0 truncate text-xs v3:text-ui-compact text-faint v3:text-muted-ink">{hit.folder}</span> : null}
      {hit.snippet ? (
        <span className="basis-full truncate pl-6 text-xs v3:text-ui-compact text-muted-ink" data-fulltext-snippet>
          <Highlighted text={hit.snippet} query={query} />
        </span>
      ) : null}
    </CommandItem>
  )
}

/** 搜尋內文模式的清單：內文符合、相關內容兩組；選一列交給 onOpen（帶命中位置的才捲到命中處）。 */
export function PaletteFulltextGroups({ state, onOpen }: {
  state: PaletteFulltextState
  onOpen: (hit: FulltextHit, keyword: string) => void
}) {
  const t = useTranslations('anywhere.palette.fulltext')
  const { exact, related, searched } = state
  return (
    <>
      {exact.length > 0 ? (
        <CommandGroup heading={t('exact', { count: exact.length })}>
          {exact.map(hit => (
            <HitItem key={hit.path} hit={hit} value={`${FULLTEXT_PREFIX}${hit.path}`} query={searched} onSelect={() => onOpen(hit, searched)} />
          ))}
        </CommandGroup>
      ) : null}
      {/* Fork（almanac 命令面板評審）：內文還在讀時先不放相關內容，免得內文符合晚到、把正在看的列往下推 */}
      {related.length > 0 && state.exactReady ? (
        <CommandGroup heading={t('related')}>
          {related.map(hit => (
            <HitItem key={hit.path} hit={hit} value={`${FULLTEXT_RELATED_PREFIX}${hit.path}`} query={searched} onSelect={() => onOpen(hit, searched)} />
          ))}
        </CommandGroup>
      ) : null}
    </>
  )
}

/** 「在內文中搜尋「…」」那一列（不含分組）。 */
export function PaletteFulltextEntryItem({ query, onSelect }: { query: string, onSelect: () => void }) {
  const t = useTranslations('anywhere.palette.fulltext')
  return (
    <CommandItem value={FULLTEXT_ENTER_VALUE} onSelect={onSelect} aria-label={t('enter', { query })}>
      <TextSearch aria-hidden className="text-muted-ink" />
      <span className="min-w-0 truncate">{t('enter', { query })}</span>
    </CommandItem>
  )
}

/** 一般模式有查詢時，最後一組的「在內文中搜尋「…」」。 */
export function PaletteFulltextEntry({ query, onSelect }: { query: string, onSelect: () => void }) {
  const t = useTranslations('anywhere.palette.fulltext')
  return (
    <CommandGroup heading={t('group')}>
      <PaletteFulltextEntryItem query={query} onSelect={onSelect} />
    </CommandGroup>
  )
}
