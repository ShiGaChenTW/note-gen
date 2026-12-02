import { lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { encodeLivePage } from '@/lib/live-pages/program'
import { createUiSlotFiles, UI_SLOT_HISTORY_LIMIT, UiSlotFileError } from './files'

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

describe('UI slot 內容檔', () => {
  let root: string
  const dir = () => join(root, '.notegen/slots')

  beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'ui-slots-')) })
  afterEach(async () => { await rm(root, { recursive: true, force: true }) })

  it('沒有資料夾或檔案時回傳 null（顯示預設），有檔案時讀出 108 格式的程式', async () => {
    const files = createUiSlotFiles(root)
    expect(await files.read('overview-below-status')).toBeNull()
    await mkdir(dir(), { recursive: true })
    expect(await files.read('overview-below-status')).toBeNull()
    const source = 'root = Page([Paragraph("自訂")])'
    await writeFile(join(dir(), 'overview-below-status.openui'), encodeLivePage(source))
    expect(await files.read('overview-below-status')).toBe(source)
    expect(await files.read('domain-overview')).toBeNull()
  })

  it('讀不懂的檔案丟 UiSlotFileError；回到預設把它改名成 .bak，之後讀到 null', async () => {
    await mkdir(dir(), { recursive: true })
    const path = join(dir(), 'domain-overview.openui')
    await writeFile(path, 'root = Page([')
    const files = createUiSlotFiles(root)
    await expect(files.read('domain-overview')).rejects.toBeInstanceOf(UiSlotFileError)
    await files.reset('domain-overview')
    expect(await files.read('domain-overview')).toBeNull()
    expect(await readFile(`${path}.bak`, 'utf8')).toBe('root = Page([')
    await files.reset('domain-overview')
  })

  it('拒絕符號連結與未登記的 id', async () => {
    await mkdir(join(root, '.notegen'), { recursive: true })
    await mkdir(join(root, 'elsewhere'))
    await symlink(join(root, 'elsewhere'), dir())
    const files = createUiSlotFiles(root)
    await expect(files.read('overview-below-status')).rejects.toBeInstanceOf(UiSlotFileError)
    await expect(files.read('../live-pages/x')).rejects.toThrow()
    await rm(dir())
    await mkdir(dir())
    await writeFile(join(root, 'target.openui'), encodeLivePage('root = Page([Paragraph("x")])'))
    await symlink(join(root, 'target.openui'), join(dir(), 'overview-below-status.openui'))
    await expect(files.read('overview-below-status')).rejects.toBeInstanceOf(UiSlotFileError)
    await expect(files.reset('overview-below-status')).rejects.toBeInstanceOf(UiSlotFileError)
  })
})

describe('UI slot 修改與版本（ALMNC-110.2）', () => {
  let root: string
  const history = (id: string) => join(root, '.notegen/slots/history', id)
  const page = (text: string) => `root = Page([Paragraph(${JSON.stringify(text)})])`
  let clock: number
  const now = () => new Date(clock)

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'ui-slots-history-'))
    clock = Date.UTC(2026, 11, 2, 1, 2, 3, 4)
  })
  afterEach(async () => { await rm(root, { recursive: true, force: true }) })

  it('套用從預設開始：寫入新內容、歷史留一份「預設」；復原上一版回到預設並刪掉那份歷史', async () => {
    const files = createUiSlotFiles(root, now)
    expect(await files.status('overview-below-status')).toEqual({ custom: false, history: 0 })
    await files.write('overview-below-status', page('第一版'))
    expect(await files.read('overview-below-status')).toBe(page('第一版'))
    expect(await readdir(history('overview-below-status'))).toEqual(['20261202T010203004Z-000.openui'])
    expect(await files.status('overview-below-status')).toEqual({ custom: true, history: 1 })

    expect(await files.undo('overview-below-status')).toBe(true)
    expect(await files.read('overview-below-status')).toBeNull()
    expect(await files.status('overview-below-status')).toEqual({ custom: false, history: 0 })
    expect(await files.undo('overview-below-status')).toBe(false)
  })

  it('連續套用保留每一版，依序復原；同一毫秒也照順序', async () => {
    const files = createUiSlotFiles(root, now)
    await files.write('domain-overview', page('一'))
    await files.write('domain-overview', page('二'))
    await files.write('domain-overview', page('三'))
    expect(await readdir(history('domain-overview'))).toEqual([
      '20261202T010203004Z-000.openui', '20261202T010203004Z-001.openui', '20261202T010203004Z-002.openui',
    ])
    await files.undo('domain-overview')
    expect(await files.read('domain-overview')).toBe(page('二'))
    await files.undo('domain-overview')
    expect(await files.read('domain-overview')).toBe(page('一'))
    await files.undo('domain-overview')
    expect(await files.read('domain-overview')).toBeNull()
    // 另一個插槽不受影響
    expect(await files.status('overview-below-status')).toEqual({ custom: false, history: 0 })
  })

  it('回到預設把自訂內容存進歷史（可再復原）；畫面顯示錯誤時的回到預設改名成 .bak、不進歷史', async () => {
    const files = createUiSlotFiles(root, now)
    await files.write('overview-below-status', page('自訂'))
    clock += 1000
    await files.reset('overview-below-status')
    expect(await files.read('overview-below-status')).toBeNull()
    expect(await files.status('overview-below-status')).toEqual({ custom: false, history: 2 })
    await files.undo('overview-below-status')
    expect(await files.read('overview-below-status')).toBe(page('自訂'))

    await files.reset('overview-below-status', { broken: true })
    expect(await files.read('overview-below-status')).toBeNull()
    expect(await readFile(join(root, '.notegen/slots/overview-below-status.openui.bak'), 'utf8')).toContain('自訂')
    expect(await files.status('overview-below-status')).toEqual({ custom: false, history: 1 })
  })

  it('壞掉或沒過檢查的現有檔案不進歷史，套用時改名成 .bak；寫入前先檢查新內容', async () => {
    await mkdir(join(root, '.notegen/slots'), { recursive: true })
    await writeFile(join(root, '.notegen/slots/domain-overview.openui'), encodeLivePage('root = Page([Unknown("x")])'))
    const files = createUiSlotFiles(root, now)
    await expect(files.write('domain-overview', 'root = Page([Unknown("y")])')).rejects.toBeInstanceOf(UiSlotFileError)
    expect(await readFile(join(root, '.notegen/slots/domain-overview.openui'), 'utf8')).toContain('Unknown("x")')
    await files.write('domain-overview', page('好的'))
    expect(await readFile(join(root, '.notegen/slots/domain-overview.openui.bak'), 'utf8')).toContain('Unknown("x")')
    await files.undo('domain-overview')
    expect(await files.read('domain-overview')).toBeNull()
  })

  it(`歷史最多留 ${UI_SLOT_HISTORY_LIMIT} 份，超過刪最舊的；只寫在 .notegen/slots 底下`, async () => {
    const files = createUiSlotFiles(root, now)
    for (let index = 0; index < UI_SLOT_HISTORY_LIMIT + 3; index++) {
      clock += 1
      await files.write('domain-overview', page(`第 ${index} 版`))
    }
    expect((await readdir(history('domain-overview'))).length).toBe(UI_SLOT_HISTORY_LIMIT)
    expect(await readdir(root)).toEqual(['.notegen'])
    expect(await readdir(join(root, '.notegen'))).toEqual(['slots'])
    expect((await readdir(join(root, '.notegen/slots'))).sort()).toEqual(['domain-overview.openui', 'history'])
    await files.undo('domain-overview')
    expect(await files.read('domain-overview')).toBe(page(`第 ${UI_SLOT_HISTORY_LIMIT + 1} 版`))
  })

  it('歷史資料夾是符號連結、或歷史檔被改壞時拒絕', async () => {
    const files = createUiSlotFiles(root, now)
    await files.write('overview-below-status', page('一'))
    const entry = join(history('overview-below-status'), (await readdir(history('overview-below-status')))[0])
    await writeFile(entry, 'root = Page([')
    await expect(files.undo('overview-below-status')).rejects.toBeInstanceOf(UiSlotFileError)
    await rm(history('overview-below-status'), { recursive: true })
    await mkdir(join(root, 'elsewhere'))
    await symlink(join(root, 'elsewhere'), history('overview-below-status'))
    await expect(files.write('overview-below-status', page('二'))).rejects.toBeInstanceOf(UiSlotFileError)
    expect(await readdir(join(root, 'elsewhere'))).toEqual([])
  })
})
