// Fork（almanac ALMNC-109）：A2UI 即時頁面的唯讀查詢與頁面檔存放。
// 查詢只讀不寫：資料夾筆記數（readDir）、單篇未完成待辦（讀檔＋indexTasks）、全筆記庫未完成待辦（筆記庫索引）。
// 頁面檔放在 <筆記庫>/.notegen/live-pages-a2ui/<名稱>.a2ui.jsonl；.notegen/ 已在檔案樹與檔案同步的排除名單裡。
import { exists, lstat, mkdir, readDir, readTextFile, writeTextFile } from '@tauri-apps/plugin-fs'
import { splitFrontmatter } from '@/lib/markdown/frontmatter-split'
import { indexTasks } from '@/lib/vault-index/index-note'
import useVaultIndexStore, { selectAllTasks, waitForVaultIndexSettled } from '@/stores/vault-index'
import { MAX_TODO_ITEMS } from './catalog'
import { type LivePage, type LivePageDataSource, MAX_PAGE_LENGTH, parsePageFile } from './page-file'

const DIRECTORY = '.notegen/live-pages-a2ui'
const EXTENSION = '.a2ui.jsonl'
const MAX_NOTE_BYTES = 512 * 1024
const MAX_TITLE_LENGTH = 300

function visibleVaultPath(path: string) {
  if (/[:\\\p{Cc}]/u.test(path) || path.split('/').some(part => !part || part.startsWith('.') || part === '..')) {
    throw new Error('Invalid vault-relative path')
  }
  return path
}

function validName(name: string) {
  return name.length > 0 && name.length <= 60 && name.trim() === name && !name.startsWith('.') &&
    !/[<>:"/\\|?*\p{Cc}]/u.test(name) && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)
}

function taskResult(titles: string[]) {
  return { count: titles.length, items: titles.slice(0, MAX_TODO_ITEMS).map(title => title.slice(0, MAX_TITLE_LENGTH)) }
}

export type LivePageQueryRunner = (source: LivePageDataSource) => Promise<unknown>

export interface DataSourceUpdate {
  version: '1.0'
  updateDataModel: { surfaceId: string; path: string; value: unknown }
}

/** 依頁面檔宣告的資料來源逐一查詢，產生要送給 A2UI 的 updateDataModel；單一查詢失敗只記錄，不影響其他。 */
export async function resolveDataSources(page: LivePage, run: LivePageQueryRunner) {
  const messages: DataSourceUpdate[] = []
  const errors: { path: string; message: string }[] = []
  for (const source of page.dataSources) {
    try {
      const value = await run(source)
      messages.push({ version: '1.0', updateDataModel: { surfaceId: page.surfaceId, path: source.path, value } })
    } catch (error) {
      errors.push({ path: source.path, message: error instanceof Error ? error.message : String(error) })
    }
  }
  return { messages, errors }
}

export function createLivePageVault(root: string) {
  const rootKey = root.replace(/\\/g, '/').replace(/\/+$/, '')
  const absolute = (relative: string) => relative ? `${rootKey}/${relative}` : rootKey

  // 每個動作都用同一個筆記庫根目錄，就算模型串流途中切換了筆記庫也不會讀寫到另一個。
  async function directory(relative: string, create = false) {
    let path = ''
    for (const segment of relative.split('/').filter(Boolean)) {
      path = path ? `${path}/${segment}` : segment
      const target = absolute(path)
      if (create && !await exists(target)) await mkdir(target, { recursive: true })
      const info = await lstat(target)
      if (!info.isDirectory || info.isSymlink) throw new Error('Expected a real vault directory')
    }
    return absolute(relative)
  }

  async function textFile(parent: string, name: string, maxBytes: number) {
    const path = `${await directory(parent)}/${name}`
    const info = await lstat(path)
    if (!info.isFile || info.isSymlink || info.size > maxBytes) throw new Error('Unsupported vault file')
    return readTextFile(path)
  }

  async function query(source: LivePageDataSource): Promise<unknown> {
    switch (source.query) {
      case 'folderNoteCount': {
        const folder = source.args.folder
        const items = await readDir(await directory(folder ? visibleVaultPath(folder) : ''))
        return { count: items.filter(item => item.isFile && !item.isSymlink && !item.name.startsWith('.') && /\.md$/i.test(item.name)).length }
      }
      case 'openNoteTasks': {
        const path = visibleVaultPath(source.args.path)
        if (!/\.md$/i.test(path)) throw new Error('Expected a Markdown note')
        const segments = path.split('/')
        const name = segments.pop()!
        const { body } = splitFrontmatter(await textFile(segments.join('/'), name, MAX_NOTE_BYTES))
        return taskResult(indexTasks(body).filter(task => !task.done).map(task => task.title))
      }
      case 'openVaultTasks': {
        await waitForVaultIndexSettled(3_000)
        const state = useVaultIndexStore.getState()
        if (state.workspace !== rootKey || state.status !== 'ready') throw new Error('Vault index is not ready')
        return taskResult(selectAllTasks(state)
          .filter(task => !task.done && !task.path.split('/').some(part => part.startsWith('.')))
          .map(task => task.title))
      }
    }
  }

  return {
    query,
    async list() {
      if (!await exists(absolute(DIRECTORY))) return []
      const items = await readDir(await directory(DIRECTORY))
      return items.filter(item => item.isFile && !item.isSymlink && item.name.endsWith(EXTENSION))
        .map(item => item.name.slice(0, -EXTENSION.length)).filter(validName).sort((a, b) => a.localeCompare(b))
    },
    async open(name: string): Promise<{ text: string; page: LivePage }> {
      if (!validName(name)) throw new Error('Invalid live page name')
      const text = await textFile(DIRECTORY, name + EXTENSION, MAX_PAGE_LENGTH * 4)
      return { text, page: parsePageFile(text) }
    },
    async save(name: string, text: string) {
      if (!validName(name)) throw new Error('Invalid live page name')
      parsePageFile(text)
      const path = `${await directory(DIRECTORY, true)}/${name}${EXTENSION}`
      await writeTextFile(path, text, { createNew: true })
    },
  }
}
