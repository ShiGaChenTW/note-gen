import { lstat, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { encodeLivePage } from '@/lib/live-pages/program'
import { createUiSlotFiles, UiSlotFileError } from './files'

vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: async (path: string) => lstat(path).then(() => true, () => false),
  lstat: async (path: string) => {
    const stat = await lstat(path)
    return { isDirectory: stat.isDirectory(), isFile: stat.isFile(), isSymlink: stat.isSymbolicLink(), size: stat.size }
  },
  readTextFile: (path: string) => readFile(path, 'utf8'),
  rename: (from: string, to: string) => rename(from, to),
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
