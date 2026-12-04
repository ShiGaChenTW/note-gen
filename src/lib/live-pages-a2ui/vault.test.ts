import { mkdtemp, mkdir, readFile, readdir, lstat, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { indexNote } from '@/lib/vault-index/index-note'
import useVaultIndexStore from '@/stores/vault-index'
import { EXAMPLE_PAGE_FILE, parsePageFile } from './page-file'
import { createLivePageVault, resolveDataSources } from './vault'

vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: async (path: string) => lstat(path).then(() => true, () => false),
  lstat: async (path: string) => {
    const stat = await lstat(path)
    return { isDirectory: stat.isDirectory(), isFile: stat.isFile(), isSymlink: stat.isSymbolicLink(), size: stat.size }
  },
  mkdir,
  readDir: (path: string) => readdir(path, { withFileTypes: true }).then(entries => entries.map(entry => ({
    name: entry.name, isFile: entry.isFile(), isDirectory: entry.isDirectory(), isSymlink: entry.isSymbolicLink(),
  }))),
  readTextFile: (path: string) => readFile(path, 'utf8'),
  writeTextFile: (path: string, content: string, options: { createNew?: boolean }) =>
    writeFile(path, content, { flag: options.createNew ? 'wx' : 'w' }),
}))

function indexVault(root: string, notes: Record<string, string>) {
  const store = useVaultIndexStore.getState()
  store.reset(root)
  store.replaceAll(new Map(Object.entries(notes).map(([path, content]) => [path, indexNote(path, content, 1)])))
  store.setStatus('ready')
}

describe('A2UI 即時頁面的唯讀查詢與頁面檔存放', () => {
  let root: string

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'live-pages-a2ui-'))
    await mkdir(join(root, '30 Projects'))
  })
  afterEach(async () => {
    useVaultIndexStore.getState().reset('')
    await rm(root, { recursive: true, force: true })
  })

  it('三種查詢只讀筆記庫：資料夾筆記數、單篇與全筆記庫的未完成待辦', async () => {
    const vault = createLivePageVault(root)
    await writeFile(join(root, '30 Projects/a.md'), '- [ ] 寄信\n- [x] 歸檔\n```md\n- [ ] 範例\n```')
    await writeFile(join(root, '30 Projects/.hidden.md'), '')
    await mkdir(join(root, '30 Projects/sub'))
    indexVault(root, { '30 Projects/a.md': '- [ ] 寄信\n- [x] 歸檔', 'b.md': '- [ ] 閱讀' })

    expect(await vault.query({ path: '/n', query: 'folderNoteCount', args: { folder: '30 Projects' } })).toEqual({ count: 1 })
    expect(await vault.query({ path: '/t', query: 'openNoteTasks', args: { path: '30 Projects/a.md' } })).toEqual({ count: 1, items: ['寄信'] })
    expect(await vault.query({ path: '/v', query: 'openVaultTasks', args: {} })).toEqual({ count: 2, items: ['寄信', '閱讀'] })
  })

  it('依頁面檔宣告的資料來源產生 updateDataModel；某個查詢失敗只記錄錯誤，其他照常', async () => {
    const vault = createLivePageVault(root)
    await writeFile(join(root, '30 Projects/a.md'), '')
    indexVault(root, { 'b.md': '- [ ] 閱讀' })
    const page = parsePageFile(EXAMPLE_PAGE_FILE)
    const result = await resolveDataSources(page, vault.query)
    expect(result.errors).toEqual([])
    expect(result.messages).toEqual([
      { version: '1.0', updateDataModel: { surfaceId: 'uat', path: '/projectNotes', value: { count: 1 } } },
      { version: '1.0', updateDataModel: { surfaceId: 'uat', path: '/openTasks', value: { count: 1, items: ['閱讀'] } } },
    ])

    await rm(join(root, '30 Projects'), { recursive: true })
    const broken = await resolveDataSources(page, vault.query)
    expect(broken.errors.map(error => error.path)).toEqual(['/projectNotes'])
    expect(broken.messages).toHaveLength(1)
  })

  it('筆記庫索引屬於別的筆記庫時不回傳資料', async () => {
    const vault = createLivePageVault(root)
    indexVault('/other', { 'b.md': '- [ ] 閱讀' })
    await expect(vault.query({ path: '/v', query: 'openVaultTasks', args: {} })).rejects.toThrow()
  })

  it('存成 .notegen/live-pages-a2ui/<名稱>.a2ui.jsonl，改筆記後重開會重查到最新內容', async () => {
    const vault = createLivePageVault(root)
    await writeFile(join(root, '30 Projects/a.md'), '- [ ] 寄信')
    expect(await vault.list()).toEqual([])
    await vault.save('UAT 追蹤', EXAMPLE_PAGE_FILE)
    expect(await vault.list()).toEqual(['UAT 追蹤'])
    expect(await readFile(join(root, '.notegen/live-pages-a2ui/UAT 追蹤.a2ui.jsonl'), 'utf8')).toBe(EXAMPLE_PAGE_FILE)
    await expect(vault.save('UAT 追蹤', EXAMPLE_PAGE_FILE)).rejects.toThrow()

    indexVault(root, { '30 Projects/a.md': '- [ ] 寄信' })
    const first = await resolveDataSources((await vault.open('UAT 追蹤')).page, vault.query)
    expect(first.messages.map(message => message.updateDataModel.value)).toEqual([{ count: 1 }, { count: 1, items: ['寄信'] }])

    await writeFile(join(root, '30 Projects/a.md'), '- [x] 寄信\n- [ ] 閱讀')
    await writeFile(join(root, '30 Projects/b.md'), '# 新筆記')
    indexVault(root, { '30 Projects/a.md': '- [x] 寄信\n- [ ] 閱讀', '30 Projects/b.md': '# 新筆記' })
    const reopened = createLivePageVault(root)
    const second = await resolveDataSources((await reopened.open('UAT 追蹤')).page, reopened.query)
    expect(second.messages.map(message => message.updateDataModel.value)).toEqual([{ count: 2 }, { count: 1, items: ['閱讀'] }])
  })

  it('拒絕越界、隱藏路徑、符號連結與不合規格的頁面', async () => {
    const vault = createLivePageVault(root)
    await symlink(tmpdir(), join(root, 'outside'))
    await expect(vault.query({ path: '/n', query: 'folderNoteCount', args: { folder: 'outside' } })).rejects.toThrow()
    await expect(vault.query({ path: '/t', query: 'openNoteTasks', args: { path: '../secret.md' } })).rejects.toThrow()
    await expect(vault.query({ path: '/t', query: 'openNoteTasks', args: { path: '.hidden/secret.md' } })).rejects.toThrow()
    await expect(vault.save('../other', EXAMPLE_PAGE_FILE)).rejects.toThrow()
    await expect(vault.save('broken', '{"version":"1.0","deleteSurface":{"surfaceId":"uat"}}')).rejects.toThrow()
  })
})
