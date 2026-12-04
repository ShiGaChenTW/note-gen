// Fork（almanac ALMNC-109）：A2UI 即時頁面的頁面檔。
// 頁面檔是 A2UI v1.0 訊息的 JSONL（一行一則）：第一行 createSurface，其後一行一個元件（updateComponents）。
// A2UI 沒有 OpenUI 的 Query()，所以資料來源寫在 createSurface.metadata.extensions.almanacDataSources：
//   [{ "path": "/projectNotes", "query": "folderNoteCount", "args": { "folder": "30 Projects" } }]
// 打開頁面時 App 依序執行這些唯讀查詢，把結果用 updateDataModel 填到 path（見 data-sources.ts）。
import { validatePayload } from '@a2ui/agent'
import { z } from 'zod/v4'
import { LIVE_PAGE_CATALOG_ID, liveA2uiCatalog } from './catalog'

export const MAX_PAGE_LENGTH = 200_000
const MAX_LINES = 400
const MAX_DATA_SOURCES = 8
export const DATA_SOURCES_EXTENSION = 'almanacDataSources'

export type LivePageErrorCode = 'empty' | 'tooLarge' | 'invalidJson' | 'invalidStructure' | 'invalidMessages' | 'invalidDataSource'

export class LivePageError extends Error {
  constructor(readonly code: LivePageErrorCode, readonly detail = '') {
    super(detail ? `${code}: ${detail}` : code)
    this.name = 'LivePageError'
  }
}

const dataPath = z.string().regex(/^(\/[A-Za-z][A-Za-z0-9_-]{0,63}){1,4}$/)
const vaultPath = z.string().max(512)
export const dataSourceSchema = z.discriminatedUnion('query', [
  z.strictObject({ path: dataPath, query: z.literal('folderNoteCount'), args: z.strictObject({ folder: vaultPath }) }),
  z.strictObject({ path: dataPath, query: z.literal('openNoteTasks'), args: z.strictObject({ path: vaultPath }) }),
  z.strictObject({ path: dataPath, query: z.literal('openVaultTasks'), args: z.strictObject({}) }),
])
export type LivePageDataSource = z.infer<typeof dataSourceSchema>
export type LivePageQuery = LivePageDataSource['query']

type Json = Record<string, unknown>
export type LivePageMessage = { version: '1.0' } & (
  | { createSurface: Json & { surfaceId: string } }
  | { updateComponents: { surfaceId: string; components: Json[] } }
  | { updateDataModel: { surfaceId: string; path?: string; value?: unknown } }
)

export interface LivePage {
  surfaceId: string
  messages: LivePageMessage[]
  dataSources: LivePageDataSource[]
}

const ALLOWED_KINDS = ['createSurface', 'updateComponents', 'updateDataModel'] as const
const surfaceId = z.string().min(1).max(64)
const envelope = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('createSurface'), body: z.looseObject({ surfaceId, catalogId: z.literal(LIVE_PAGE_CATALOG_ID) }) }),
  z.object({ kind: z.literal('updateComponents'), body: z.looseObject({ surfaceId, components: z.array(z.looseObject({})).max(64) }) }),
  z.object({ kind: z.literal('updateDataModel'), body: z.looseObject({ surfaceId }) }),
])

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function kindOf(message: Json): (typeof ALLOWED_KINDS)[number] {
  const keys = Object.keys(message).filter(key => key !== 'version')
  if (message.version !== '1.0' || keys.length !== 1) throw new LivePageError('invalidStructure', 'Each line must be one A2UI v1.0 message')
  const kind = ALLOWED_KINDS.find(allowed => allowed === keys[0])
  if (!kind) throw new LivePageError('invalidStructure', `Message type ${keys[0]} is not allowed`)
  return kind
}

function overlaps(a: string, b: string) {
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`)
}

export function readDataSources(createSurface: Json): LivePageDataSource[] {
  const metadata = createSurface.metadata
  const raw = isRecord(metadata) && isRecord(metadata.extensions) ? metadata.extensions[DATA_SOURCES_EXTENSION] : undefined
  if (raw === undefined) return []
  const parsed = z.array(dataSourceSchema).max(MAX_DATA_SOURCES).safeParse(raw)
  if (!parsed.success) throw new LivePageError('invalidDataSource', parsed.error.issues[0]?.message ?? '')
  const sources = parsed.data
  sources.forEach((source, index) => {
    if (source.path === '/answers' || source.path.startsWith('/answers/')) {
      throw new LivePageError('invalidDataSource', '/answers is reserved for page answers')
    }
    if (sources.slice(0, index).some(other => overlaps(other.path, source.path))) {
      throw new LivePageError('invalidDataSource', `Overlapping data path ${source.path}`)
    }
  })
  return sources
}

/** 驗證一組（模型產生或貼上的）訊息：只能有一個 Almanac 元件目錄的畫面，元件與綁定要通過 A2UI 驗證。 */
export function validatePageMessages(input: unknown[]): LivePage {
  if (input.length === 0) throw new LivePageError('empty')
  if (input.length > MAX_LINES) throw new LivePageError('tooLarge')
  const messages = input.map(message => {
    if (!isRecord(message)) throw new LivePageError('invalidStructure', 'Each line must be a JSON object')
    const kind = kindOf(message)
    const checked = envelope.safeParse({ kind, body: message[kind] })
    if (!checked.success) throw new LivePageError('invalidStructure', checked.error.issues[0]?.message ?? '')
    return message as LivePageMessage
  })
  const first = messages[0]
  if (!('createSurface' in first)) throw new LivePageError('invalidStructure', 'The first line must be createSurface')
  const id = first.createSurface.surfaceId
  for (const message of messages.slice(1)) {
    if ('createSurface' in message) throw new LivePageError('invalidStructure', 'Only one surface per page')
    const target = 'updateComponents' in message ? message.updateComponents.surfaceId : message.updateDataModel.surfaceId
    if (target !== id) throw new LivePageError('invalidStructure', 'All messages must target the page surface')
  }
  const dataSources = readDataSources(first.createSurface)
  try {
    validatePayload([liveA2uiCatalog], messages)
  } catch (error) {
    throw new LivePageError('invalidMessages', error instanceof Error ? error.message : String(error))
  }
  return { surfaceId: id, messages, dataSources }
}

export function parsePageFile(text: string): LivePage {
  if (text.length > MAX_PAGE_LENGTH) throw new LivePageError('tooLarge')
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  if (lines.length > MAX_LINES) throw new LivePageError('tooLarge')
  const messages = lines.map((line, index) => {
    try {
      return JSON.parse(line) as unknown
    } catch {
      throw new LivePageError('invalidJson', `Line ${index + 1}`)
    }
  })
  return validatePageMessages(messages)
}

function removePointer(target: Json, path: string) {
  const segments = path.split('/').slice(1)
  const last = segments.pop()!
  let node: unknown = target
  for (const segment of segments) {
    if (!isRecord(node)) return
    node = node[segment]
  }
  if (isRecord(node)) delete node[last]
}

/** 存檔用的頁面資料：去掉資料來源的查詢結果（重開時重查），留下問題卡的回答等頁面自己的資料。 */
export function snapshotPageData(model: unknown, sources: LivePageDataSource[]): Json {
  if (!isRecord(model)) return {}
  const copy = structuredClone(model)
  for (const source of sources) removePointer(copy, source.path)
  return copy
}

/** 頁面檔：createSurface 一行（含資料來源宣告與頁面資料），其後一行一個元件，方便閱讀與比對差異。 */
export function serializePageFile(messages: LivePageMessage[], data: Json): string {
  const first = messages[0]
  if (!first || !('createSurface' in first)) throw new LivePageError('invalidStructure')
  const { components: initial, ...surface } = first.createSurface
  delete surface.dataModel
  const byId = new Map<string, Json>()
  const add = (list: unknown) => {
    if (!Array.isArray(list)) return
    for (const component of list) if (isRecord(component) && typeof component.id === 'string') byId.set(component.id, component)
  }
  add(initial)
  for (const message of messages) if ('updateComponents' in message) add(message.updateComponents.components)
  const ordered = [...byId.values()].sort((a, b) => Number(b.id === 'root') - Number(a.id === 'root'))
  const lines: object[] = [{
    version: '1.0',
    createSurface: Object.keys(data).length ? { ...surface, dataModel: data } : surface,
  }]
  for (const component of ordered) {
    lines.push({ version: '1.0', updateComponents: { surfaceId: surface.surfaceId, components: [component] } })
  }
  return `${lines.map(line => JSON.stringify(line)).join('\n')}\n`
}

const example: LivePageMessage[] = [
  {
    version: '1.0',
    createSurface: {
      surfaceId: 'uat',
      catalogId: LIVE_PAGE_CATALOG_ID,
      metadata: {
        extensions: {
          [DATA_SOURCES_EXTENSION]: [
            { path: '/projectNotes', query: 'folderNoteCount', args: { folder: '30 Projects' } },
            { path: '/openTasks', query: 'openVaultTasks', args: {} },
          ],
        },
      },
    },
  },
  {
    version: '1.0',
    updateComponents: {
      surfaceId: 'uat',
      components: [
        { id: 'root', component: 'Page', children: ['projectNotes', 'openTaskCount', 'openTasks', 'release'] },
        { id: 'projectNotes', component: 'NumberCard', title: '30 Projects 筆記數', value: { '@path': '/projectNotes/count' } },
        { id: 'openTaskCount', component: 'NumberCard', title: '未完成待辦', value: { '@path': '/openTasks/count' } },
        { id: 'openTasks', component: 'TodoList', title: '還沒勾掉的待辦', items: { '@path': '/openTasks/items' } },
        {
          id: 'release',
          component: 'QuestionCard',
          question: 'D1 刪除修正何時裝進正式版？',
          choices: ['今天', '下次更新', '先不裝'],
          value: { '@path': '/answers/release' },
          action: { event: { name: 'answer', context: { choice: { '@path': '/answers/release' } } } },
        },
      ],
    },
  },
]

export const EXAMPLE_PAGE_FILE = serializePageFile(example, {})
