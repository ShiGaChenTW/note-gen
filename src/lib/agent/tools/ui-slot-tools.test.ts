// Fork（almanac ALMNC-110.2）：夥伴修改可自訂區塊的工具——權限邊界、插槽對應、檢查與重試、預覽後套用／放棄。
import { lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { encodeLivePage } from '@/lib/live-pages/program'
import { useUiSlotStore, type UiSlotProposal, type UiSlotProposalDecision } from '@/stores/ui-slots'
import { AgentPermissionEngine } from '../permission-engine'
import type { AgentTool, AgentToolExecutionContext } from '../types'
import { appLocale, buildUiSlotTools, UI_SLOT_TOOL_NAMES, uiSlotToolsAvailable, type UiSlotToolDeps } from './ui-slot-tools'

const env = vi.hoisted(() => ({ tauri: true, mobile: false, flag: true, pages: false }))
vi.mock('@/lib/check', () => ({ checkIsTauri: () => env.tauri, isMobileDevice: () => env.mobile }))
vi.mock('@/stores/setting', () => ({ default: { getState: () => ({ almanacUiSlotsV1: env.flag, almanacUiSlotsDomainPageV1: env.pages }) } }))
vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: async (path: string) => lstat(path).then(() => true, () => false),
  lstat: async (path: string) => {
    const stat = await lstat(path)
    return { isDirectory: stat.isDirectory(), isFile: stat.isFile(), isSymlink: stat.isSymbolicLink(), size: stat.size }
  },
  readTextFile: (path: string) => readFile(path, 'utf8'),
  rename: (from: string, to: string) => rename(from, to),
  mkdir: (path: string) => mkdir(path),
  readDir: async (path: string) => (await readdir(path, { withFileTypes: true })).map(entry => ({
    name: entry.name, isFile: entry.isFile(), isDirectory: entry.isDirectory(), isSymlink: entry.isSymbolicLink(),
  })),
  writeTextFile: (path: string, content: string, options?: { createNew?: boolean }) => writeFile(path, content, { flag: options?.createNew ? 'wx' : 'w' }),
  remove: (path: string) => unlink(path),
}))

const NOTE = '筆記/會議.md'
const page = (text: string) => `root = Page([Paragraph(${JSON.stringify(text)})])`
let root: string
let decisions: UiSlotProposalDecision[]
let proposals: UiSlotProposal[]
let changed: string[]
let tools: Record<string, AgentTool>

function context(runId = 'run-1', signal?: AbortSignal): AgentToolExecutionContext {
  return { runId, signal, context: { userInput: '把總覽的區塊改成…' } }
}

async function listFiles(dir = root, prefix = ''): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const nested = await Promise.all(entries.map(entry => entry.isDirectory()
    ? listFiles(join(dir, entry.name), `${prefix}${entry.name}/`)
    : Promise.resolve([`${prefix}${entry.name}`])))
  return nested.flat().sort()
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'ui-slot-tools-'))
  await mkdir(join(root, '筆記'))
  await writeFile(join(root, NOTE), '# 會議\n')
  decisions = []
  proposals = []
  changed = []
  env.tauri = true
  env.mobile = false
  env.flag = true
  env.pages = false
  const deps: UiSlotToolDeps = {
    workspace: async () => root,
    locale: () => 'zh-TW',
    pagesEnabled: async () => env.pages,
    requestDecision: async proposal => {
      proposals.push(proposal)
      return decisions.shift() ?? 'discard'
    },
    onChanged: slotId => { changed.push(slotId) },
    newId: () => `proposal-${proposals.length + 1}`,
  }
  tools = Object.fromEntries(buildUiSlotTools(deps).map(tool => [tool.name, tool]))
})
afterEach(async () => { await rm(root, { recursive: true, force: true }) })

describe('ui_slot 工具的權限邊界', () => {
  it('只有列出、讀取、提出修改三個工具；只有提出修改會寫，且它的輸入只收登記表裡的插槽 id，不收路徑', () => {
    expect(Object.keys(tools)).toEqual([...UI_SLOT_TOOL_NAMES])
    expect(tools.ui_slot_list.risk).toBe('read')
    expect(tools.ui_slot_read.risk).toBe('read')
    const propose = tools.ui_slot_propose_edit
    expect(propose.ownApproval).toBe(true)
    expect(Object.keys(propose.inputSchema.properties ?? {})).toEqual(['slotId', 'source', 'summary'])
    expect(propose.inputSchema.additionalProperties).toBe(false)
    expect(propose.inputSchema.properties?.slotId?.enum).toEqual(['overview-below-status', 'domain-overview', 'domain-page'])
  })

  it('未登記的插槽或路徑一律拒絕，什麼都不寫', async () => {
    decisions.push('apply')
    for (const slotId of ['../../筆記/會議.md', NOTE, '.notegen/slots/overview-below-status', 'missing']) {
      const result = await tools.ui_slot_propose_edit.execute({ slotId, source: page('x'), summary: '改' }, context())
      expect(result, slotId).toMatchObject({ ok: false, error: 'UNKNOWN_UI_SLOT' })
    }
    expect(proposals).toEqual([])
    expect(await listFiles()).toEqual([NOTE])
    expect(await readFile(join(root, NOTE), 'utf8')).toBe('# 會議\n')
  })

  it('套用後只多出 .notegen/slots 底下的檔案，筆記不變', async () => {
    decisions.push('apply')
    const result = await tools.ui_slot_propose_edit.execute({ slotId: 'overview-below-status', source: page('新總覽'), summary: '換成新總覽' }, context())
    expect(result).toMatchObject({ ok: true, data: { slotId: 'overview-below-status', applied: true } })
    const files = await listFiles()
    expect(files.filter(path => path !== NOTE).every(path => path.startsWith('.notegen/slots/'))).toBe(true)
    expect(files).toContain('.notegen/slots/overview-below-status.openui')
    expect(await readFile(join(root, NOTE), 'utf8')).toBe('# 會議\n')
  })

  it('一般確認面板不再疊一層（預覽就是確認）；只讀模式擋下', () => {
    const engine = new AgentPermissionEngine()
    expect(engine.evaluate(tools.ui_slot_propose_edit, {}, 'ask')).toEqual({ allowed: true, requiresApproval: false })
    expect(engine.evaluate(tools.ui_slot_propose_edit, {}, 'auto-edit')).toEqual({ allowed: true, requiresApproval: false })
    expect(engine.evaluate(tools.ui_slot_propose_edit, {}, 'read-only').allowed).toBe(false)
    expect(engine.evaluate(tools.ui_slot_list, {}, 'read-only').allowed).toBe(true)
  })

  it('只在旗標打開、V3、桌面版時提供', async () => {
    expect(await uiSlotToolsAvailable()).toBe(true)
    env.flag = false
    expect(await uiSlotToolsAvailable()).toBe(false)
    env.flag = true
    env.mobile = true
    expect(await uiSlotToolsAvailable()).toBe(false)
    env.mobile = false
    env.tauri = false
    expect(await uiSlotToolsAvailable()).toBe(false)
  })
})

describe('ui_slot_list：畫面名稱對應', () => {
  it('不給名稱列出全部；說「總覽」對到總覽，說「領域總覽」對到領域總覽', async () => {
    const all = await tools.ui_slot_list.execute({}, context())
    expect((all.data as { slots: unknown[] }).slots).toHaveLength(2)
    expect(await tools.ui_slot_list.execute({ screen: '總覽' }, context())).toMatchObject({ ok: true, data: { match: 'matched', slot: { slotId: 'overview-below-status' } } })
    expect(await tools.ui_slot_list.execute({ screen: '領域總覽' }, context())).toMatchObject({ data: { match: 'matched', slot: { slotId: 'domain-overview' } } })
  })

  it('對不到或多個候選：結果要夥伴先用 ask_user_question 問使用者，並附候選', async () => {
    const none = await tools.ui_slot_list.execute({ screen: '行事曆' }, context())
    expect(none).toMatchObject({ ok: true, data: { match: 'none' } })
    expect(none.message).toMatch(/ask_user_question/)
    expect(none.message).toContain('總覽狀態區下方')
    const ambiguous = await tools.ui_slot_list.execute({ screen: '總覽和領域頁' }, context())
    expect(ambiguous).toMatchObject({ data: { match: 'ambiguous' } })
    expect(ambiguous.message).toMatch(/ask_user_question/)
    expect((ambiguous.data as { candidates: Array<{ slotId: string }> }).candidates.map(slot => slot.slotId)).toEqual(['overview-below-status', 'domain-overview'])
  })
})

describe('ui_slot_read', () => {
  it('沒有內容檔時讀到預設內容與寫法說明；有自訂內容時讀到自訂內容', async () => {
    const result = await tools.ui_slot_read.execute({ slotId: 'domain-overview' }, context())
    expect(result).toMatchObject({ ok: true, data: { isDefault: true } })
    const data = result.data as { source: string, guide: string }
    expect(data.source).toContain('每個領域頁')
    expect(data.guide).toContain('Page')
    await mkdir(join(root, '.notegen/slots'), { recursive: true })
    await writeFile(join(root, '.notegen/slots/domain-overview.openui'), encodeLivePage(page('自訂')))
    expect(await tools.ui_slot_read.execute({ slotId: 'domain-overview' }, context())).toMatchObject({ data: { isDefault: false, source: page('自訂') } })
  })
})

describe('ui_slot_propose_edit：檢查、預覽、套用與放棄', () => {
  it('檢查失敗不進預覽：第一次請夥伴修正重試，修正後才預覽並在套用後寫入、留前一版', async () => {
    const invalid = await tools.ui_slot_propose_edit.execute({ slotId: 'overview-below-status', source: 'root = Page([Chart("x")])', summary: '圖表' }, context())
    expect(invalid).toMatchObject({ ok: false, error: 'INVALID_UI_SLOT_PAGE' })
    expect(invalid.message).toMatch(/call ui_slot_propose_edit once more/)
    expect(proposals).toEqual([])

    decisions.push('apply')
    const applied = await tools.ui_slot_propose_edit.execute({ slotId: 'overview-below-status', source: '```openui\n' + page('待釐清問題') + '\n```', summary: '先列待釐清問題' }, context())
    expect(applied.ok).toBe(true)
    expect(proposals).toHaveLength(1)
    expect(proposals[0]).toMatchObject({ slotId: 'overview-below-status', slotName: '總覽狀態區下方', after: page('待釐清問題'), summary: '先列待釐清問題' })
    expect(proposals[0].before).toContain('這一塊可以自訂')
    expect(changed).toEqual(['overview-below-status'])
    expect(await readFile(join(root, '.notegen/slots/overview-below-status.openui'), 'utf8')).toBe(encodeLivePage(page('待釐清問題')))
    expect(await readdir(join(root, '.notegen/slots/history/overview-below-status'))).toHaveLength(1)
  })

  it('連續兩次檢查失敗就停：回報原因、不再接受這次執行的提案；新的一次執行重新計算', async () => {
    const first = await tools.ui_slot_propose_edit.execute({ slotId: 'domain-overview', source: 'root = Page([', summary: '壞' }, context())
    expect(first.error).toBe('INVALID_UI_SLOT_PAGE')
    const second = await tools.ui_slot_propose_edit.execute({ slotId: 'domain-overview', source: 'w = Mutation("folderNoteCount", {folder: ""})\nroot = Page([Paragraph("x")])', summary: '壞' }, context())
    expect(second).toMatchObject({ ok: false, error: 'INVALID_UI_SLOT_PAGE_FINAL' })
    expect(second.message).toContain('mutation-disabled')
    expect(second.message).toMatch(/Do not retry/)
    const third = await tools.ui_slot_propose_edit.execute({ slotId: 'domain-overview', source: page('好'), summary: '好' }, context())
    expect(third.error).toBe('UI_SLOT_RETRY_EXHAUSTED')
    expect(proposals).toEqual([])
    expect(await listFiles()).toEqual([NOTE])

    decisions.push('apply')
    expect((await tools.ui_slot_propose_edit.execute({ slotId: 'domain-overview', source: page('好'), summary: '好' }, context('run-2'))).ok).toBe(true)
  })

  it('放棄：什麼都不寫（沒有內容檔、沒有歷史、筆記庫不多任何檔案）', async () => {
    decisions.push('discard')
    const result = await tools.ui_slot_propose_edit.execute({ slotId: 'overview-below-status', source: page('新'), summary: '新' }, context())
    expect(result).toMatchObject({ ok: false, error: 'USER_DISCARDED' })
    expect(proposals).toHaveLength(1)
    expect(changed).toEqual([])
    expect(await listFiles()).toEqual([NOTE])
  })

  it('跟目前一樣不預覽；預覽期間內容被改過就不寫', async () => {
    const same = await tools.ui_slot_propose_edit.execute({
      slotId: 'domain-overview',
      source: page('這一塊可以自訂：之後對夥伴說一句話，就能在每個領域頁加上你想看的內容。'),
      summary: '不變',
    }, context())
    expect(same.error).toBe('NO_CHANGE')

    const staleTools = buildUiSlotTools({
      workspace: async () => root,
      locale: () => 'zh-TW',
      pagesEnabled: async () => false,
      requestDecision: async () => {
        await mkdir(join(root, '.notegen/slots'), { recursive: true })
        await writeFile(join(root, '.notegen/slots/domain-overview.openui'), encodeLivePage(page('別處改的')))
        return 'apply'
      },
      onChanged: () => {},
      newId: () => 'stale',
    })
    const stale = await staleTools[2].execute({ slotId: 'domain-overview', source: page('夥伴的'), summary: '改' }, context())
    expect(stale.error).toBe('UI_SLOT_CHANGED')
    expect(await readFile(join(root, '.notegen/slots/domain-overview.openui'), 'utf8')).toBe(encodeLivePage(page('別處改的')))
  })
})

describe('預設內容的語言跟畫面一致', () => {
  it('用 App 選的語言（app-language，同 NextIntlProvider），不是 <html lang>；讀不到時用 App 的預設語言', () => {
    const storage = new Map<string, string>([['app-language', 'zh-TW']])
    vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null })
    try {
      expect(appLocale()).toBe('zh-TW')
      storage.set('app-language', 'en')
      expect(appLocale()).toBe('en')
      vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') } })
      expect(appLocale()).toBe('zh')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('ui_slot_propose_edit：預覽期間換了筆記庫', () => {
  it('不寫進任何一個筆記庫', async () => {
    let current = root
    const other = await mkdtemp(join(tmpdir(), 'ui-slot-tools-other-'))
    const [, , propose] = buildUiSlotTools({
      workspace: async () => current,
      locale: () => 'zh-TW',
      pagesEnabled: async () => false,
      requestDecision: async () => {
        current = other
        return 'apply'
      },
      onChanged: () => {},
      newId: () => 'switch',
    })
    expect((await propose.execute({ slotId: 'domain-overview', source: page('夥伴的'), summary: '改' }, context())).error).toBe('WORKSPACE_CHANGED')
    expect(await listFiles()).toEqual([NOTE])
    expect(await readdir(other)).toEqual([])
    await rm(other, { recursive: true, force: true })
  })
})

describe('useUiSlotStore.requestDecision', () => {
  const proposal = (id: string): UiSlotProposal => ({ id, slotId: 'domain-overview', slotName: '領域總覽', before: 'a', after: 'b', summary: 's' })

  it('按套用或放棄回傳決定並清掉預覽；新的預覽取代舊的（舊的算放棄）；中止算放棄', async () => {
    const store = useUiSlotStore.getState()
    const first = store.requestDecision(proposal('one'))
    expect(useUiSlotStore.getState().proposal?.id).toBe('one')
    const second = store.requestDecision(proposal('two'))
    await expect(first).resolves.toBe('discard')
    useUiSlotStore.getState().decide('one', 'apply')
    useUiSlotStore.getState().decide('two', 'apply')
    await expect(second).resolves.toBe('apply')
    expect(useUiSlotStore.getState().proposal).toBeUndefined()

    const controller = new AbortController()
    const third = store.requestDecision(proposal('three'), controller.signal)
    controller.abort()
    await expect(third).resolves.toBe('discard')
    expect(useUiSlotStore.getState().proposal).toBeUndefined()
  })
})

// ALMNC-110.3：領域頁版面（整頁插槽）——子旗標關閉時不列出也不能改；打開後用整頁的元件庫檢查與寫法說明，流程同區塊。
describe('領域頁版面（domain-page）', () => {
  const DEFAULT = 'root = DomainPage([DomainLinks(), Position(), StartHere(), Chapters(), KeyConclusions(), OpenQuestions(), CustomBlock()])'
  const REORDERED = 'root = DomainPage([DomainLinks(), KeyConclusions(), Position(), Chapters(), OpenQuestions(), CustomBlock()])'

  it('子旗標關閉：不列出、讀取與提出修改都回報已關閉，什麼都不寫', async () => {
    const all = await tools.ui_slot_list.execute({}, context())
    expect((all.data as { slots: Array<{ slotId: string }> }).slots.map(slot => slot.slotId)).toEqual(['overview-below-status', 'domain-overview'])
    // 沒有整頁插槽可選：最接近的是領域總覽那一塊
    expect(await tools.ui_slot_list.execute({ screen: '領域頁版面' }, context())).toMatchObject({ data: { match: 'matched', slot: { slotId: 'domain-overview' } } })
    expect(await tools.ui_slot_read.execute({ slotId: 'domain-page' }, context())).toMatchObject({ ok: false, error: 'UI_SLOT_DISABLED' })
    decisions.push('apply')
    expect(await tools.ui_slot_propose_edit.execute({ slotId: 'domain-page', source: REORDERED, summary: '重排' }, context())).toMatchObject({ ok: false, error: 'UI_SLOT_DISABLED' })
    expect(proposals).toEqual([])
    expect(await listFiles()).toEqual([NOTE])
  })

  it('子旗標打開：列出（kind page）、說「領域頁版面」對到它，讀到預設版面與整頁的寫法說明', async () => {
    env.pages = true
    const all = await tools.ui_slot_list.execute({}, context())
    expect((all.data as { slots: Array<{ slotId: string, kind: string }> }).slots).toContainEqual(expect.objectContaining({ slotId: 'domain-page', kind: 'page' }))
    expect(await tools.ui_slot_list.execute({ screen: '領域頁版面' }, context())).toMatchObject({ data: { match: 'matched', slot: { slotId: 'domain-page' } } })
    // 「領域總覽」還是那一塊自訂區塊，不會被整頁搶走
    expect(await tools.ui_slot_list.execute({ screen: '領域總覽' }, context())).toMatchObject({ data: { match: 'matched', slot: { slotId: 'domain-overview' } } })
    const read = await tools.ui_slot_read.execute({ slotId: 'domain-page' }, context())
    expect(read).toMatchObject({ ok: true, data: { isDefault: true, source: DEFAULT } })
    const guide = (read.data as { guide: string }).guide
    expect(guide).toContain('DomainPage(')
    expect(guide).toContain('KeyConclusions()')
    expect(guide).toMatch(/hide a native block, leave it out/)
  })

  it('檢查用整頁的元件庫：區塊的 Page、重複的原生區塊都退回請夥伴修正；修正後預覽、套用、留前一版', async () => {
    env.pages = true
    const wrongRoot = await tools.ui_slot_propose_edit.execute({ slotId: 'domain-page', source: 'root = Page([Paragraph("x")])', summary: '錯' }, context())
    expect(wrongRoot).toMatchObject({ ok: false, error: 'INVALID_UI_SLOT_PAGE' })
    expect(wrongRoot.message).toMatch(/root = DomainPage/)
    const duplicate = await tools.ui_slot_propose_edit.execute({ slotId: 'domain-page', source: 'root = DomainPage([Chapters(), Chapters()])', summary: '重複' }, context('run-2'))
    expect(duplicate).toMatchObject({ ok: false, error: 'INVALID_UI_SLOT_PAGE' })
    expect(duplicate.message).toContain('duplicate-block: Chapters')
    // 區塊插槽不收 DomainPage
    const blockSlot = await tools.ui_slot_propose_edit.execute({ slotId: 'domain-overview', source: REORDERED, summary: '錯' }, context('run-3'))
    expect(blockSlot.error).toBe('INVALID_UI_SLOT_PAGE')
    expect(proposals).toEqual([])

    decisions.push('apply')
    const applied = await tools.ui_slot_propose_edit.execute({ slotId: 'domain-page', source: REORDERED, summary: '重點結論移到最上面、拿掉從這裡開始' }, context('run-4'))
    expect(applied).toMatchObject({ ok: true, data: { slotId: 'domain-page', applied: true } })
    expect(proposals[0]).toMatchObject({ slotId: 'domain-page', slotName: '領域頁版面', before: DEFAULT, after: REORDERED })
    expect(changed).toEqual(['domain-page'])
    expect(await readFile(join(root, '.notegen/slots/domain-page.openui'), 'utf8')).toBe(encodeLivePage(REORDERED))
    expect(await readdir(join(root, '.notegen/slots/history/domain-page'))).toHaveLength(1)
    expect(await readFile(join(root, NOTE), 'utf8')).toBe('# 會議\n')
  })
})
