// Fork（almanac ALMNC-110.3）：領域頁整頁的頁面檔——預設內容、檢查、給夥伴的寫法說明。
// 檢查沿用即時頁面（createPageValidator：唯讀 Query、不准 Mutation／狀態），root 必須是 DomainPage，
// 另外同一個原生區塊只能出現一次（出現兩次會有兩份一樣的互動區塊，例如兩個章節清單）。
import { createPageValidator } from '@/lib/live-pages/program'
import { DOMAIN_BLOCK_COMPONENTS, DOMAIN_BLOCKS, DOMAIN_PAGE_MAX_BLOCKS, domainPageLibrary, domainPageTypeName } from './domain-page-library'

/** 預設頁面＝原生畫面的順序，全部顯示（registry 的 domain-page 預設內容要跟這個一樣，見測試）。 */
export const DOMAIN_PAGE_DEFAULT_SOURCE = `root = DomainPage([${DOMAIN_BLOCKS.map(block => `${block.component}()`).join(', ')}])`

const NATIVE = new Set(DOMAIN_BLOCK_COMPONENTS)

export const validateDomainPage = createPageValidator(domainPageLibrary, 'DomainPage', parsed => {
  const blocks = (parsed.root?.props as { blocks?: unknown } | undefined)?.blocks
  if (!Array.isArray(blocks)) return 'invalid-page'
  const seen = new Set<string>()
  for (const block of blocks) {
    const name = domainPageTypeName(block)
    if (!name || !NATIVE.has(name)) continue
    if (seen.has(name)) return `duplicate-block: ${name}`
    seen.add(name)
  }
  return null
})

function examples(locale: string) {
  const [reminder, links, plan] = (locale === 'zh-TW'
    ? ['先看重點結論，再回頭補待釐清。', '常用', '研究計畫']
    : locale.startsWith('zh')
      ? ['先看重点结论，再回头补待厘清。', '常用', '研究计划']
      : ['Read the key conclusions first, then the open questions.', 'Shortcuts', 'Research plan']).map(text => JSON.stringify(text))
  return [
    DOMAIN_PAGE_DEFAULT_SOURCE,
    // 重排＋隱藏：重點結論移到最上面、拿掉「從這裡開始」
    'root = DomainPage([DomainLinks(), KeyConclusions(), Position(), Chapters(), OpenQuestions(), CustomBlock()])',
    // 加入：在最下面加一段文字與連結
    `root = DomainPage([DomainLinks(), Position(), StartHere(), Chapters(), KeyConclusions(), OpenQuestions(), CustomBlock(), Paragraph(${reminder}), LinkList(${links}, [Link(${plan}, "Projects/Plan.md")])])`,
  ]
}

export function domainPageSystemPrompt(locale = 'en') {
  return domainPageLibrary.prompt({
    preamble: 'Write one OpenUI Lang program that lays out the domain page (領域頁) of Almanac. The page shows the blocks of every domain in this order. Native blocks take no arguments and show that domain\'s own content with all their clicks; you only choose their order and which ones to show. Start from the current page and change only what the user asked.',
    toolCalls: false,
    bindings: false,
    builtinFunctions: false,
    additionalRules: [
      `Output only OpenUI Lang. Start with root = DomainPage([...]). At most ${DOMAIN_PAGE_MAX_BLOCKS} blocks.`,
      'To reorder blocks, change their order. To hide a native block, leave it out. Never repeat a native block.',
      'The title, back button, counts and actions at the top are fixed and always shown; they are not blocks.',
      'To add content, use Paragraph, NumberCard, TodoList or LinkList. They are the same for every domain. Link targets are vault-relative Markdown note paths or https URLs.',
      'Queries (folderNoteCount, openNoteTasks, openVaultTasks) are read-only. Never use Mutation, auto-refresh, state variables, or action expressions.',
      'Write added card titles and text in the language of the request.',
    ],
    examples: examples(locale),
  })
}
