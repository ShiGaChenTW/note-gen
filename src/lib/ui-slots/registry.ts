// Fork（almanac ALMNC-110.1）：可自訂區塊（UI slot）登記表。原生畫面不動，只在登記的位置留一塊由 OpenUI 畫的區塊；
// 夥伴之後（110.2）只改這一塊的 .notegen/slots/<id>.openui。沒有檔案時顯示這裡的預設內容。
// id 固定（是檔名，也是夥伴指定要改哪一塊的依據），不要改名；新增插槽時同步加 messages 的 uiSlots.slots.<id>。

export interface UiSlotDefinition {
  /** 固定 id，也是檔名 `.notegen/slots/<id>.openui`。 */
  id: string
  /** 中文名稱（夥伴與 Scott 用這個名字指定區塊）。 */
  name: string
  /** 所在畫面與位置。 */
  screen: string
  /** Fork（almanac ALMNC-110.2）：使用者可能用來指這一塊的說法（畫面名稱），給 resolveUiSlot 對應。 */
  aliases: readonly string[]
  /**
   * Fork（almanac ALMNC-110.3）：block＝畫面上一塊區塊（即時頁面的元件庫，root = Page）；page＝整頁版面
   * （領域頁整頁的元件庫，root = DomainPage，見 domain-page-library.tsx），另外要打開整頁子旗標才出現。
   */
  kind: 'block' | 'page'
  /** 預設內容（OpenUI Lang；block 是 root = Page([...])，page 是 root = DomainPage([...])）。 */
  defaultSource: (locale: string) => string
}

function pick(locale: string, text: { zhTW: string, zh: string, en: string }) {
  return locale === 'zh-TW' ? text.zhTW : locale.startsWith('zh') ? text.zh : text.en
}

/** 領域頁整頁的預設內容（跟 domain-page-program.ts 的 DOMAIN_PAGE_DEFAULT_SOURCE 一樣；這裡不 import OpenUI）。 */
const DOMAIN_PAGE_DEFAULT = 'root = DomainPage([DomainLinks(), Position(), StartHere(), Chapters(), KeyConclusions(), OpenQuestions(), CustomBlock()])'

function paragraph(text: string) {
  return `root = Page([Paragraph(${JSON.stringify(text)})])`
}

export const UI_SLOTS = [
  {
    id: 'overview-below-status',
    kind: 'block',
    name: '總覽狀態區下方',
    screen: '總覽（V3 主導覽第一頁，today-v3-screen）的「狀態」三格下方',
    aliases: ['總覽', '总览', '總覽頁', '總覽狀態區', '狀態區下方', 'overview', 'overview page'],
    defaultSource: locale => paragraph(pick(locale, {
      zhTW: '這一塊可以自訂：之後對夥伴說一句話，就能換成你想在總覽看到的內容。',
      zh: '这一块可以自定义：之后对伙伴说一句话，就能换成你想在总览看到的内容。',
      en: 'This block is customizable. Later, tell your companion what you want to see on the overview and it will appear here.',
    })),
  },
  {
    id: 'domain-overview',
    kind: 'block',
    name: '領域總覽',
    screen: '知識 › 領域頁（domains-tab 的 DomainDetail）五區塊下方的自訂區塊，每個領域共用；只改這一塊的內容（要重排、隱藏或加入領域頁的區塊用「領域頁版面」）',
    aliases: ['領域總覽', '领域总览', '領域頁', '领域页', '領域', '领域', 'domain overview', 'domain page', 'domain'],
    defaultSource: locale => paragraph(pick(locale, {
      zhTW: '這一塊可以自訂：之後對夥伴說一句話，就能在每個領域頁加上你想看的內容。',
      zh: '这一块可以自定义：之后对伙伴说一句话，就能在每个领域页加上你想看的内容。',
      en: 'This block is customizable. Later, tell your companion what to add to every domain page and it will appear here.',
    })),
  },
  {
    // Fork（almanac ALMNC-110.3）：領域頁整頁試點。預設內容＝原生畫面的順序（domain-page-program.ts 的 DOMAIN_PAGE_DEFAULT_SOURCE）。
    id: 'domain-page',
    kind: 'page',
    name: '領域頁版面',
    screen: '知識 › 領域頁（DomainDetail）整頁：相關領域、定位問題、從這裡開始、章節、重點結論、待釐清、領域總覽自訂區塊的排列與顯示，每個領域共用',
    aliases: ['領域頁版面', '领域页版面', '領域總覽版面', '领域总览版面', '領域頁排列', '領域頁區塊', '整頁', '整个页面', 'domain page layout', 'domain layout'],
    defaultSource: () => DOMAIN_PAGE_DEFAULT,
  },
] as const satisfies readonly UiSlotDefinition[]

export type UiSlotId = (typeof UI_SLOTS)[number]['id']

export function findUiSlot(id: string): UiSlotDefinition | undefined {
  return UI_SLOTS.find(slot => slot.id === id)
}

export type UiSlotMatch =
  | { status: 'matched', slot: UiSlotDefinition }
  | { status: 'ambiguous', candidates: UiSlotDefinition[] }
  | { status: 'none' }

function normalizeScreenName(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[\s「」『』"'“”‘’]/g, '')
}

/**
 * Fork（almanac ALMNC-110.2）：把使用者說的畫面名稱（例如「總覽」「領域頁的區塊」）對到插槽。
 * 完全等於 id、名稱或別名的直接對到；否則看名稱裡提到哪些別名。某個別名只是另一個插槽別名的一部分時不算
 * （「領域總覽」裡的「總覽」算領域總覽，不算總覽）。剩一個插槽就對到，兩個以上是多個候選，沒有就是對不到；
 * 對不到或多個候選時夥伴要先問使用者。
 */
export function resolveUiSlot(screen: string, slots: readonly UiSlotDefinition[] = UI_SLOTS): UiSlotMatch {
  const query = normalizeScreenName(screen)
  if (!query) return { status: 'none' }
  const names = (slot: UiSlotDefinition) => [slot.id, slot.name, ...slot.aliases].map(normalizeScreenName).filter(Boolean)
  const exact = slots.filter(slot => names(slot).includes(query))
  if (exact.length === 1) return { status: 'matched', slot: exact[0] }
  if (exact.length > 1) return { status: 'ambiguous', candidates: exact }
  const mentioned = slots.map(slot => ({ slot, hits: names(slot).filter(name => query.includes(name)) }))
  const candidates = mentioned.filter(({ slot, hits }) => hits.some(hit =>
    !mentioned.some(other => other.slot !== slot && other.hits.some(longer => longer.length > hit.length && longer.includes(hit))),
  )).map(({ slot }) => slot)
  if (candidates.length === 1) return { status: 'matched', slot: candidates[0] }
  return candidates.length ? { status: 'ambiguous', candidates } : { status: 'none' }
}
