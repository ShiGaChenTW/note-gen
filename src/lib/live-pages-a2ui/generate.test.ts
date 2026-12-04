import { MessageProcessor } from '@a2ui/web_core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { liveA2uiCatalog } from './catalog'
import { generateLivePage, livePageSystemPrompt } from './generate'

const ai = vi.hoisted(() => ({
  config: { model: 'test-model', baseURL: 'https://models.example/v1' } as { model: string; baseURL: string } | undefined,
  chunks: [] as string[],
  requests: [] as unknown[],
}))

vi.mock('@/lib/ai/utils', () => ({
  getAISettings: async () => ai.config,
  withFastAiRequestOptions: (params: unknown) => params,
  createOpenAIClient: async () => ({
    chat: {
      completions: {
        create: async (params: unknown) => {
          ai.requests.push(params)
          return (async function* () {
            for (const content of ai.chunks) yield { choices: [{ delta: { content } }] }
            yield { choices: [], usage: { prompt_tokens: 1200, completion_tokens: 180 } }
          })()
        },
      },
    },
  }),
}))

const reply = `好的，這是頁面：
<a2ui>
surface("uat", extensions={almanacDataSources: [{path: "/projectNotes", query: "folderNoteCount", args: {folder: "30 Projects"}}, {path: "/openTasks", query: "openVaultTasks", args: {}}]})
root = Page([notes, count, tasks, release])
notes = NumberCard("30 Projects 筆記數", $/projectNotes/count)
count = NumberCard("未完成待辦", $/openTasks/count)
tasks = TodoList("還沒勾掉的待辦", $/openTasks/items)
release = QuestionCard("D1 刪除修正何時裝進正式版？", ["今天", "下次更新", "先不裝"], $/answers/release, Event("answer"))
</a2ui>`

function chunked(text: string, size = 23) {
  const out: string[] = []
  for (let index = 0; index < text.length; index += size) out.push(text.slice(index, index + size))
  return out
}

describe('A2UI 即時頁面的 AI 產生', () => {
  beforeEach(() => {
    ai.config = { model: 'test-model', baseURL: 'https://models.example/v1' }
    ai.requests = []
    ai.chunks = chunked(reply)
  })

  it('範例依需求語言挑選：中文需求給中文範例，英文需求給英文範例', () => {
    expect(livePageSystemPrompt('幫我做一頁')).toContain('未完成待辦')
    expect(livePageSystemPrompt('make a page')).toContain('Open tasks')
    expect(livePageSystemPrompt('make a page')).not.toContain('未完成待辦')
  })

  it('系統提示由 @a2ui/agent 依元件目錄產生，並說明資料來源與四個元件', () => {
    const prompt = livePageSystemPrompt()
    for (const name of ['NumberCard', 'TodoList', 'QuestionCard', 'Page', 'almanacDataSources', 'folderNoteCount', 'openNoteTasks', 'openVaultTasks', '<a2ui>']) {
      expect(prompt).toContain(name)
    }
  })

  it('串流時邊收邊建立畫面，結束後回傳驗證過的訊息與 token 用量', async () => {
    const renderer = new MessageProcessor([liveA2uiCatalog])
    const texts: string[] = []
    let surfacesDuringStream = 0
    const result = await generateLivePage('幫我做一頁 UAT 追蹤', renderer, text => {
      texts.push(text)
      surfacesDuringStream = Math.max(surfacesDuringStream, renderer.model.surfacesMap.size)
    }, new AbortController().signal)

    expect(result).not.toBeNull()
    expect(surfacesDuringStream).toBe(1)
    expect(texts.at(-1)).toBe(reply)
    expect(result!.usage).toEqual({ input: 1200, output: 180 })
    expect(result!.page.dataSources.map(source => source.query)).toEqual(['folderNoteCount', 'openVaultTasks'])
    expect(renderer.model.surfacesMap.get('uat')?.componentsModel.get('release')).toBeDefined()
    const request = ai.requests[0] as { messages: { role: string; content: string }[] }
    expect(request.messages[0]).toEqual({ role: 'system', content: livePageSystemPrompt('幫我做一頁 UAT 追蹤') })
    expect(request.messages[1]).toEqual({ role: 'user', content: '幫我做一頁 UAT 追蹤' })
  })

  it('模型用了目錄外的元件時丟出錯誤，不會建立不合規格的頁面', async () => {
    ai.chunks = chunked('<a2ui>\nsurface("x")\nroot = Page([s])\ns = Script("alert(1)")\n</a2ui>')
    const renderer = new MessageProcessor([liveA2uiCatalog])
    await expect(generateLivePage('壞掉', renderer, () => undefined, new AbortController().signal)).rejects.toThrow()
  })

  it('沒有設定模型時回傳 null，讓畫面改用手動貼上', async () => {
    ai.config = undefined
    const renderer = new MessageProcessor([liveA2uiCatalog])
    expect(await generateLivePage('x', renderer, () => undefined, new AbortController().signal)).toBeNull()
    expect(ai.requests).toEqual([])
  })
})
