// Fork（almanac ALMNC-110.3）：領域頁整頁的頁面檔檢查與寫法說明。
import { describe, expect, it } from 'vitest'
import { DOMAIN_BLOCKS } from './domain-page-library'
import { DOMAIN_PAGE_DEFAULT_SOURCE, domainPageSystemPrompt, validateDomainPage } from './domain-page-program'

describe('validateDomainPage', () => {
  it('預設頁面＝七個原生區塊依原生順序', () => {
    expect(DOMAIN_PAGE_DEFAULT_SOURCE).toBe('root = DomainPage([DomainLinks(), Position(), StartHere(), Chapters(), KeyConclusions(), OpenQuestions(), CustomBlock()])')
    expect(validateDomainPage(DOMAIN_PAGE_DEFAULT_SOURCE)).toBeNull()
    expect(DOMAIN_BLOCKS.map(block => block.key)).toEqual(['links', 'position', 'start', 'chapters', 'conclusions', 'open', 'custom'])
  })

  it.each([
    ['重排', 'root = DomainPage([KeyConclusions(), DomainLinks(), Position(), Chapters(), OpenQuestions(), CustomBlock(), StartHere()])'],
    ['隱藏（拿掉原生區塊）', 'root = DomainPage([DomainLinks(), Chapters()])'],
    ['全部拿掉', 'root = DomainPage([])'],
    ['加入卡片與唯讀 Query', 'root = DomainPage([Position(), Paragraph("提醒"), LinkList("常用", [Link("計畫", "Projects/Plan.md")]), TodoList("待辦", tasks.items)])\ntasks = Query("openVaultTasks", {}, {count: 0, items: []})'],
    ['用參照', 'root = DomainPage([links, Chapters()])\nlinks = DomainLinks()'],
  ])('%s：通過', (_case, source) => {
    expect(validateDomainPage(source)).toBeNull()
  })

  it.each([
    ['區塊的 root', 'root = Page([Paragraph("x")])', 'Unknown component "Page"'],
    ['重複的原生區塊', 'root = DomainPage([Chapters(), Position(), Chapters()])', 'duplicate-block: Chapters'],
    ['用參照重複', 'root = DomainPage([a, a])\na = KeyConclusions()', 'duplicate-block: KeyConclusions'],
    ['元件未定義', 'root = DomainPage([Chart("x")])', 'Unknown component'],
    ['原生區塊帶參數', 'root = DomainPage([Position("x")])', ''],
    ['Mutation', 'w = Mutation("folderNoteCount", {folder: ""})\nroot = DomainPage([Position()])', 'mutation-disabled'],
    ['不支援的 Query', 'root = DomainPage([NumberCard("x", q.count)])\nq = Query("deleteNote", {}, {count: 0})', 'unsupported-query'],
    ['解析不完整', 'root = DomainPage([Position()', ''],
  ])('%s：退回', (_case, source, reason) => {
    const result = validateDomainPage(source)
    expect(result).not.toBeNull()
    expect(result).toContain(reason)
  })

  it('寫法說明：列出原生區塊、怎麼重排／隱藏／加入，範例都過得了檢查', () => {
    const guide = domainPageSystemPrompt('zh-TW')
    for (const block of DOMAIN_BLOCKS) expect(guide).toContain(`${block.component}()`)
    expect(guide).toMatch(/leave it out/)
    expect(guide).toMatch(/Never repeat a native block/)
    expect(guide).toContain('先看重點結論')
    const examples = guide.split('\n').filter(line => line.startsWith('root = DomainPage('))
    expect(examples.length).toBeGreaterThanOrEqual(3)
    for (const line of examples) {
      expect(validateDomainPage(line), line).toBeNull()
    }
  })
})
