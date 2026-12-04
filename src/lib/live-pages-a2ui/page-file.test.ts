import { describe, expect, it } from 'vitest'
import { LIVE_PAGE_CATALOG_ID } from './catalog'
import { EXAMPLE_PAGE_FILE, LivePageError, parsePageFile, serializePageFile, snapshotPageData } from './page-file'

const line = (message: object) => JSON.stringify({ version: '1.0', ...message })
const create = (extra: object = {}) => line({ createSurface: { surfaceId: 'uat', catalogId: LIVE_PAGE_CATALOG_ID, ...extra } })
const components = (list: object[]) => line({ updateComponents: { surfaceId: 'uat', components: list } })
const root = { id: 'root', component: 'Page', children: ['n'] }
const card = { id: 'n', component: 'NumberCard', title: '筆記', value: { '@path': '/notes/count' } }

function errorCode(text: string) {
  try {
    parsePageFile(text)
  } catch (error) {
    expect(error).toBeInstanceOf(LivePageError)
    return (error as LivePageError).code
  }
  throw new Error('expected parsePageFile to throw')
}

describe('A2UI 即時頁面檔', () => {
  it('範例頁面通過驗證，讀出資料來源宣告', () => {
    const page = parsePageFile(EXAMPLE_PAGE_FILE)
    expect(page.surfaceId).toBe('uat')
    expect(page.dataSources).toEqual([
      { path: '/projectNotes', query: 'folderNoteCount', args: { folder: '30 Projects' } },
      { path: '/openTasks', query: 'openVaultTasks', args: {} },
    ])
    expect(page.messages[0]).toHaveProperty('createSurface')
  })

  it('一行一則訊息，可以略過空白行', () => {
    const page = parsePageFile(`${create()}\n\n${components([root, card])}\n`)
    expect(page.messages).toHaveLength(2)
    expect(page.dataSources).toEqual([])
  })

  it('擋下未知元件', () => {
    expect(errorCode(`${create()}\n${components([{ id: 'root', component: 'Script', src: 'x' }])}`)).toBe('invalidMessages')
  })

  it('擋下不是 JSON 的行', () => {
    expect(errorCode(`${create()}\nroot = Page([])`)).toBe('invalidJson')
  })

  it('只接受 Almanac 元件目錄與 v1.0', () => {
    expect(errorCode(line({ createSurface: { surfaceId: 'uat', catalogId: 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json' } })))
      .toBe('invalidStructure')
    expect(errorCode(JSON.stringify({ version: '0.9', createSurface: { surfaceId: 'uat', catalogId: LIVE_PAGE_CATALOG_ID } })))
      .toBe('invalidStructure')
  })

  it('只接受建立、更新元件與更新資料三種訊息，且只有一個畫面', () => {
    expect(errorCode(`${create()}\n${line({ callRendererFunction: { surfaceId: 'uat', callId: '1', call: 'openUrl', args: {} } })}`)).toBe('invalidStructure')
    expect(errorCode(`${create()}\n${line({ deleteSurface: { surfaceId: 'uat' } })}`)).toBe('invalidStructure')
    expect(errorCode(`${components([root])}`)).toBe('invalidStructure')
    expect(errorCode(`${create()}\n${line({ updateComponents: { surfaceId: 'other', components: [root] } })}`)).toBe('invalidStructure')
  })

  it('擋下未知查詢、錯誤參數與重複路徑', () => {
    const sources = (list: object[]) => create({ metadata: { extensions: { almanacDataSources: list } } })
    expect(errorCode(`${sources([{ path: '/x', query: 'deleteNote', args: {} }])}\n${components([root, card])}`)).toBe('invalidDataSource')
    expect(errorCode(`${sources([{ path: '/x', query: 'folderNoteCount', args: { folder: 1 } }])}\n${components([root, card])}`)).toBe('invalidDataSource')
    expect(errorCode(`${sources([{ path: 'x', query: 'openVaultTasks', args: {} }])}\n${components([root, card])}`)).toBe('invalidDataSource')
    const twice = { path: '/x', query: 'openVaultTasks', args: {} }
    expect(errorCode(`${sources([twice, twice])}\n${components([root, card])}`)).toBe('invalidDataSource')
  })

  it('頁面太大時擋下', () => {
    expect(errorCode(`${create()}\n${components([root, { ...card, title: 'x'.repeat(300_000) }])}`)).toBe('tooLarge')
  })

  it('存檔時一行一個元件、保留頁面資料，但不存資料來源的查詢結果', () => {
    const page = parsePageFile(EXAMPLE_PAGE_FILE)
    const data = snapshotPageData({ projectNotes: { count: 9 }, openTasks: { count: 1, items: ['寄信'] }, answers: { d1: '今天' } }, page.dataSources)
    expect(data).toEqual({ answers: { d1: '今天' } })

    const text = serializePageFile(page.messages, data)
    const lines = text.trim().split('\n')
    // createSurface 一行，加上 Page、兩張數字卡、待辦清單、問題卡各一行
    expect(lines).toHaveLength(6)
    expect(lines[1]).toContain('"id":"root"')
    const reparsed = parsePageFile(text)
    expect(reparsed.dataSources).toEqual(page.dataSources)
    const created = reparsed.messages[0] as { createSurface: { dataModel?: unknown } }
    expect(created.createSurface.dataModel).toEqual({ answers: { d1: '今天' } })
  })
})
