// Fork（almanac ALMNC-109）：用 App 目前設定的主要模型產生 A2UI 即時頁面。
// 系統提示由 @a2ui/agent 依元件目錄產生（預設 A2UI Express 格式：模型寫精簡語法，agent 編譯成 v1.0 JSON 訊息），
// 再加上 Almanac 的資料來源規則。模型串流時把每段文字餵給 agent 的解析器，驗證過的訊息直接套到畫面上。
import { A2uiGenerator, CatalogConfig, RendererState, type ResponsePart } from '@a2ui/agent'
import type { MessageProcessor } from '@a2ui/web_core'
import { createOpenAIClient, getAISettings, withFastAiRequestOptions } from '@/lib/ai/utils'
import { LIVE_PAGE_CATALOG_ID, liveA2uiCatalog } from './catalog'
import { type LivePage, MAX_PAGE_LENGTH, validatePageMessages } from './page-file'

const ALMANAC_RULES = `# Almanac live page

Build exactly one page for the user's request, inside a single <a2ui> block. Write every title, question and choice in the language of the request.

1. Start with surface(...) that declares the vault data the page needs, one data source per line and closed with ]}), then root = Page([...]) on its own line.
2. Every item in almanacDataSources has all three keys: path, query and args. The app runs these read-only queries every time the page opens and writes each result at its path. Only these queries exist:
   - {path: "/<name>", query: "folderNoteCount", args: {folder: "<folder>"}} -> {count}: notes directly in that folder. Copy the folder name exactly as the request writes it, including numbers. Use "" for the vault root.
   - {path: "/<name>", query: "openNoteTasks", args: {path: "<folder>/<note>.md"}} -> {count, items}: unfinished tasks in one note.
   - {path: "/<name>", query: "openVaultTasks", args: {}} -> {count, items}: unfinished "- [ ]" tasks in the whole vault.
3. Bind cards to the results: NumberCard value $/<name>/count, TodoList items $/<name>/items. Never write numbers or task titles yourself.
4. QuestionCard stores the chosen label at $/answers/<name> and sends Event("answer"). Copy the question and its three choices from the request.
5. Use only Page, NumberCard, TodoList and QuestionCard, at most 16 cards.`

// 範例依需求的語言挑：裝置端小模型常照抄範例的標題語言（ALMNC-108 的觀察）。
const EXAMPLES = {
  zh: `Example request: 顯示 00 Inbox 的筆記數和全部未完成待辦數，列出待辦，問我何時整理，選項早上、中午、晚上。
<a2ui>
surface("page", extensions={almanacDataSources: [
  {path: "/inbox", query: "folderNoteCount", args: {folder: "00 Inbox"}},
  {path: "/tasks", query: "openVaultTasks", args: {}}
]})
root = Page([inbox, taskCount, tasks, review])
inbox = NumberCard("00 Inbox 筆記數", $/inbox/count)
taskCount = NumberCard("未完成待辦", $/tasks/count)
tasks = TodoList("未完成的待辦", $/tasks/items)
review = QuestionCard("何時整理收件匣？", ["早上", "中午", "晚上"], $/answers/review, Event("answer"))
</a2ui>`,
  en: `Example request: Show how many notes are in 00 Inbox and how many tasks are open, list the tasks, and ask when to review: morning, noon or evening.
<a2ui>
surface("page", extensions={almanacDataSources: [
  {path: "/inbox", query: "folderNoteCount", args: {folder: "00 Inbox"}},
  {path: "/tasks", query: "openVaultTasks", args: {}}
]})
root = Page([inbox, taskCount, tasks, review])
inbox = NumberCard("00 Inbox notes", $/inbox/count)
taskCount = NumberCard("Open tasks", $/tasks/count)
tasks = TodoList("Open tasks", $/tasks/items)
review = QuestionCard("When should I review the inbox?", ["Morning", "Noon", "Evening"], $/answers/review, Event("answer"))
</a2ui>`,
}

const generator = new A2uiGenerator([new CatalogConfig(liveA2uiCatalog)])

function createProcessor() {
  return generator.createProcessor({ supportedCatalogIds: [LIVE_PAGE_CATALOG_ID] })
}

const cachedPrompts = new Map<keyof typeof EXAMPLES, string>()
/** 系統提示＝Almanac 規則＋依需求語言挑的範例＋@a2ui/agent 依元件目錄產生的 A2UI Express 說明。 */
export function livePageSystemPrompt(request = '') {
  const language = /\p{Script=Han}/u.test(request) ? 'zh' : 'en'
  let prompt = cachedPrompts.get(language)
  if (!prompt) {
    prompt = `${ALMANAC_RULES}\n\n${EXAMPLES[language]}\n\n${createProcessor().promptSnippet}`
    cachedPrompts.set(language, prompt)
  }
  return prompt
}

export interface LivePageUsage {
  input: number
  output: number
}

export interface GeneratedLivePage {
  /** 模型原始輸出（A2UI Express） */
  raw: string
  page: LivePage
  usage: LivePageUsage | null
}

/**
 * 產生頁面。renderer 是畫面用的 MessageProcessor：串流途中每個通過驗證的訊息都會直接套上去，畫面跟著長出來。
 * 沒設定模型時回傳 null。模型輸出不合規格時丟出錯誤（A2uiError 或 LivePageError）。
 */
export async function generateLivePage(
  request: string,
  renderer: MessageProcessor,
  onText: (raw: string) => void,
  signal: AbortSignal,
): Promise<GeneratedLivePage | null> {
  const config = await getAISettings()
  if (!config?.model || !config.baseURL) return null

  const client = await createOpenAIClient(config)
  signal.throwIfAborted()
  const params = withFastAiRequestOptions({
    model: config.model,
    messages: [
      { role: 'system', content: livePageSystemPrompt(request) },
      { role: 'user', content: request },
    ],
    stream: true,
  }, config)

  let raw = ''
  let usage: LivePageUsage | null = null
  const messages: unknown[] = []
  const collect = (parts: ResponsePart[]) => {
    for (const part of parts) if (part.type === 'a2ui') messages.push(...part.a2ui)
  }

  async function receive(includeUsage: boolean) {
    const stream = processorStream()
    const response = await client.chat.completions.create(includeUsage
      ? { ...params, stream_options: { include_usage: true } }
      : params, { signal })
    for await (const chunk of response) {
      signal.throwIfAborted()
      if (chunk.usage) usage = { input: chunk.usage.prompt_tokens, output: chunk.usage.completion_tokens }
      const delta = chunk.choices[0]?.delta.content
      if (!delta) continue
      raw += delta
      if (raw.length > MAX_PAGE_LENGTH) throw new Error('Live page is too long')
      collect(stream.feed(delta))
      onText(raw)
    }
    collect(stream.close())
  }

  function processorStream() {
    return createProcessor().openStream({ state: RendererState.of(renderer) })
  }

  try {
    await receive(true)
  } catch (error) {
    // 有些相容 OpenAI 的服務不認得 stream_options；還沒收到內容時，拿掉它重試一次。
    if (raw || signal.aborted || !(error instanceof Error) || !/stream_options/i.test(error.message)) throw error
    usage = null
    await receive(false)
  }

  return { raw, page: validatePageMessages(messages), usage }
}
