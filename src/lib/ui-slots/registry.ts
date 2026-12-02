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
  /** 預設內容（OpenUI Lang，root = Page([...])）。 */
  defaultSource: (locale: string) => string
}

function pick(locale: string, text: { zhTW: string, zh: string, en: string }) {
  return locale === 'zh-TW' ? text.zhTW : locale.startsWith('zh') ? text.zh : text.en
}

function paragraph(text: string) {
  return `root = Page([Paragraph(${JSON.stringify(text)})])`
}

export const UI_SLOTS = [
  {
    id: 'overview-below-status',
    name: '總覽狀態區下方',
    screen: '總覽（V3 主導覽第一頁，today-v3-screen）的「狀態」三格下方',
    defaultSource: locale => paragraph(pick(locale, {
      zhTW: '這一塊可以自訂：之後對夥伴說一句話，就能換成你想在總覽看到的內容。',
      zh: '这一块可以自定义：之后对伙伴说一句话，就能换成你想在总览看到的内容。',
      en: 'This block is customizable. Later, tell your companion what you want to see on the overview and it will appear here.',
    })),
  },
  {
    id: 'domain-overview',
    name: '領域總覽',
    screen: '知識 › 領域頁（domains-tab 的 DomainDetail）五區塊下方，每個領域共用',
    defaultSource: locale => paragraph(pick(locale, {
      zhTW: '這一塊可以自訂：之後對夥伴說一句話，就能在每個領域頁加上你想看的內容。',
      zh: '这一块可以自定义：之后对伙伴说一句话，就能在每个领域页加上你想看的内容。',
      en: 'This block is customizable. Later, tell your companion what to add to every domain page and it will appear here.',
    })),
  },
] as const satisfies readonly UiSlotDefinition[]

export type UiSlotId = (typeof UI_SLOTS)[number]['id']

export function findUiSlot(id: string): UiSlotDefinition | undefined {
  return UI_SLOTS.find(slot => slot.id === id)
}
