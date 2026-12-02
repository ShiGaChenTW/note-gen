'use client'

// Fork（almanac ALMNC-110.3）：領域頁整頁的 OpenUI 元件庫。原生區塊各包成一個沒有參數的元件（DomainLinks、Position…），
// 元件本身不畫任何東西，只向畫面要那一塊的原生 React 元件（DomainPageHostContext，由 domains-tab 的 DomainDetail 提供），
// 所以點出處筆記、跳相關領域、拆章節等互動照舊；OpenUI 只決定排列與顯示哪些。另外可以加即時頁面的幾種唯讀卡片。
// 沒有 host（例如對話裡的修改預覽）時，原生區塊交給 host 畫佔位；這個檔案不認得領域資料，也不 import domains-tab。
import { createContext, useContext, type ReactNode } from 'react'
import { z } from 'zod/v4'
import { livePageCards } from '@/lib/live-pages/library'
import { createLibrary, defineComponent } from '@/lib/live-pages/openui-local'

/** 原生區塊：key 是畫面用的代號，component 是 OpenUI 元件名（頁面檔裡寫的名字）。順序＝原生畫面的順序（預設頁面）。 */
export const DOMAIN_BLOCKS = [
  { key: 'links', component: 'DomainLinks', description: 'Native block: links to the parent, related and adjacent domains (上層、相關、相鄰) with the Explore button. As the first block it sits in the title area, as on the native page.' },
  { key: 'position', component: 'Position', description: 'Native block 定位問題: the question this domain answers.' },
  { key: 'start', component: 'StartHere', description: 'Native block 從這裡開始: the reading order, shown once the domain has enough notes.' },
  { key: 'chapters', component: 'Chapters', description: 'Native block 章節: the notes grouped by chapter, with split and open-note actions.' },
  { key: 'conclusions', component: 'KeyConclusions', description: 'Native block 重點結論: key conclusions with links to their source notes.' },
  { key: 'open', component: 'OpenQuestions', description: 'Native block 待釐清: contradictions, open questions and knowledge gaps with sources.' },
  { key: 'custom', component: 'CustomBlock', description: 'Native block 領域總覽自訂區塊: the separate customizable block shared by every domain page (changed through its own slot, domain-overview).' },
] as const

export type DomainBlockKey = (typeof DOMAIN_BLOCKS)[number]['key']
export type DomainBlockPlacement = 'header' | 'flow'

export interface DomainPageHost {
  /** 固定的頁首（返回、領域名稱、統計、動作與版面按鈕）；links＝放在頁首的相關領域（頁面第一塊是 DomainLinks 時），否則 null。 */
  header: (links: ReactNode) => ReactNode
  /** 一個原生區塊；placement＝放在頁首（只有 DomainLinks 會）或頁面裡。 */
  block: (key: DomainBlockKey, placement: DomainBlockPlacement) => ReactNode
}

export const DomainPageHostContext = createContext<DomainPageHost | null>(null)
const PlacementContext = createContext<DomainBlockPlacement>('flow')

function NativeBlock({ blockKey }: { blockKey: DomainBlockKey }) {
  const host = useContext(DomainPageHostContext)
  const placement = useContext(PlacementContext)
  return <>{host?.block(blockKey, placement) ?? null}</>
}

// 每個元件要自己的 z.object（OpenUI 依 schema 物件認元件，共用同一個物件只會留下最後一個）。
const empty = () => z.object({})
const [links, position, start, chapters, conclusions, open, custom] = DOMAIN_BLOCKS

const DomainLinks = defineComponent({ name: links.component, description: links.description, props: empty(), component: () => <NativeBlock blockKey={links.key} /> })
const Position = defineComponent({ name: position.component, description: position.description, props: empty(), component: () => <NativeBlock blockKey={position.key} /> })
const StartHere = defineComponent({ name: start.component, description: start.description, props: empty(), component: () => <NativeBlock blockKey={start.key} /> })
const Chapters = defineComponent({ name: chapters.component, description: chapters.description, props: empty(), component: () => <NativeBlock blockKey={chapters.key} /> })
const KeyConclusions = defineComponent({ name: conclusions.component, description: conclusions.description, props: empty(), component: () => <NativeBlock blockKey={conclusions.key} /> })
const OpenQuestions = defineComponent({ name: open.component, description: open.description, props: empty(), component: () => <NativeBlock blockKey={open.key} /> })
const CustomBlock = defineComponent({ name: custom.component, description: custom.description, props: empty(), component: () => <NativeBlock blockKey={custom.key} /> })

const { NumberCard, TodoList, Paragraph, LinkList, Link, openLink } = livePageCards

/** 一頁最多幾塊（原生 7 塊＋加入的卡片）。 */
export const DOMAIN_PAGE_MAX_BLOCKS = 24

function typeNameOf(node: unknown): string | undefined {
  return node && typeof node === 'object' && 'typeName' in node && typeof node.typeName === 'string' ? node.typeName : undefined
}

const DomainPage = defineComponent({
  name: 'DomainPage',
  description: 'Root of a domain page: the fixed title area, then these blocks top to bottom. Leave a native block out to hide it; each native block at most once.',
  props: z.object({
    blocks: z.array(z.union([
      DomainLinks.ref, Position.ref, StartHere.ref, Chapters.ref, KeyConclusions.ref, OpenQuestions.ref, CustomBlock.ref,
      Paragraph.ref, NumberCard.ref, TodoList.ref, LinkList.ref,
    ])).max(DOMAIN_PAGE_MAX_BLOCKS),
  }),
  component: function RenderDomainPage({ props, renderNode }) {
    const host = useContext(DomainPageHostContext)
    const blocks: unknown[] = props.blocks ?? []
    const leadingLinks = typeNameOf(blocks[0]) === DomainLinks.name
    return (
      <div className="flex flex-col gap-5">
        {host?.header(leadingLinks ? <PlacementContext.Provider value="header">{renderNode(blocks[0])}</PlacementContext.Provider> : null)}
        {renderNode(leadingLinks ? blocks.slice(1) : blocks)}
      </div>
    )
  },
})

export const domainPageLibrary = createLibrary({
  root: DomainPage.name,
  components: [DomainPage, DomainLinks, Position, StartHere, Chapters, KeyConclusions, OpenQuestions, CustomBlock, Paragraph, NumberCard, TodoList, LinkList, Link],
  actions: [openLink],
})

/** 原生區塊的 OpenUI 元件名。 */
export const DOMAIN_BLOCK_COMPONENTS: readonly string[] = DOMAIN_BLOCKS.map(block => block.component)
export { typeNameOf as domainPageTypeName }
