import { buildMessage, createParser, parseMessage } from './openui-local'
import { livePageLibrary } from './library'

export const MAX_PAGE_LENGTH = 16_384
export const QUERY_NAMES = ['folderNoteCount', 'openNoteTasks', 'openVaultTasks'] as const

export function normalizeLivePageSource(source: string) {
  return source.trim().replace(/^```(?:openui(?:-lang)?)?\s*\n([\s\S]*?)\n```$/i, '$1').trim()
}

type PageLibrary = Pick<typeof livePageLibrary, 'toJSONSchema'>
type ParsedPage = ReturnType<ReturnType<typeof createParser>['parse']>

/**
 * Fork（almanac ALMNC-110.3）：同一套檢查（長度、唯讀 Query、不准 Mutation／狀態、沒有孤立或解析錯誤、root 是指定元件）
 * 給不同的元件庫用；領域頁整頁（lib/ui-slots/domain-page-program.ts）用自己的元件庫與根元件，再加自己的檢查（extra）。
 */
export function createPageValidator(library: PageLibrary, rootName: string, extra?: (parsed: ParsedPage) => string | null) {
  const schema = library.toJSONSchema()
  return (source: string): string | null => {
    if (!source || source.length > MAX_PAGE_LENGTH) return 'invalid-length'
    if (source.includes(']]>openui:')) return 'message-marker'
    try {
      const parsed = createParser(schema, rootName).parse(source)
      if (parsed.mutationStatements.length) return 'mutation-disabled'
      if (parsed.queryStatements.length > 8 || parsed.queryStatements.some(({ toolAST, refreshAST }) =>
        refreshAST || toolAST?.k !== 'Str' || !QUERY_NAMES.some(name => name === toolAST.v),
      )) return 'unsupported-query'
      if (Object.keys(parsed.stateDeclarations).length) return 'state-declarations-disabled'
      if (parsed.meta.orphaned.length) return `unused-statement: ${parsed.meta.orphaned[0]}`
      if (parsed.meta.errors.length) return parsed.meta.errors[0].message
      if (parsed.meta.incomplete || parsed.meta.unresolved.length || parsed.root?.typeName !== rootName || parsed.root.partial) {
        return 'invalid-page'
      }
      return extra?.(parsed) ?? null
    } catch {
      return 'invalid-page'
    }
  }
}

export const validateLivePage = createPageValidator(livePageLibrary, 'Page')

export function encodeLivePage(source: string) {
  return buildMessage({ content: source, attributes: { version: '1' }, end: true })
}

export function decodeLivePage(raw: string) {
  const message = parseMessage(raw)
  if (message.attributes.version !== '1' || !message.end) throw new Error('Unsupported live page file')
  return message.content
}
