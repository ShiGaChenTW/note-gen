// Fork（almanac ALMNC-122.12）：兩個視窗同時編輯同一篇筆記不互相覆蓋。
// 每個編輯器各自記得「上次讀到／寫入的磁碟內容」（EditorTextSaveState.content）；存檔前比對磁碟：
// 磁碟還是那個版本（或已經是要寫的內容）才寫，磁碟比較新就不覆蓋，改寫到旁邊的 .conflict-<uuid> 檔並回傳它的路徑。
import { beforeEach, describe, expect, it, vi } from 'vitest'

const disk = vi.hoisted(() => new Map<string, string>())

vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: async (path: string) => disk.has(path),
  readTextFile: async (path: string) => {
    if (!disk.has(path)) throw new Error(`missing ${path}`)
    return disk.get(path)!
  },
  writeTextFile: async (path: string, content: string, options?: { createNew?: boolean }) => {
    if (options?.createNew && disk.has(path)) throw new Error(`exists ${path}`)
    disk.set(path, content)
  },
}))

import { saveEditorText, type EditorTextSaveState } from './editor-text-save'

const NOTE = '/vault/筆記.md'

beforeEach(() => {
  disk.clear()
  disk.set(NOTE, '原文')
})

describe('saveEditorText（多視窗）', () => {
  it('磁碟還是上次讀到的版本：直接寫入並記下新版本', async () => {
    const state: EditorTextSaveState = { content: '原文' }
    expect(await saveEditorText({ path: NOTE }, '主視窗改的', state)).toBeNull()
    expect(disk.get(NOTE)).toBe('主視窗改的')
    expect(state.content).toBe('主視窗改的')
  })

  it('另一個視窗先存了：這邊不覆蓋，改存到衝突副本', async () => {
    const mainWindow: EditorTextSaveState = { content: '原文' }
    const editorWindow: EditorTextSaveState = { content: '原文' }
    expect(await saveEditorText({ path: NOTE }, '獨立視窗改的', editorWindow)).toBeNull()

    const recovery = await saveEditorText({ path: NOTE }, '主視窗改的', mainWindow)
    expect(recovery).toMatch(/^\/vault\/筆記\.conflict-.+\.md$/)
    expect(disk.get(NOTE)).toBe('獨立視窗改的')
    expect(disk.get(recovery!)).toBe('主視窗改的')
  })

  it('衝突之後繼續打字：一直寫進同一個衝突副本，原檔不動', async () => {
    const stale: EditorTextSaveState = { content: '原文' }
    disk.set(NOTE, '別的視窗改的')
    const recovery = await saveEditorText({ path: NOTE }, '第一次', stale)
    expect(await saveEditorText({ path: NOTE }, '第二次', stale)).toBe(recovery)
    expect(disk.get(recovery!)).toBe('第二次')
    expect(disk.get(NOTE)).toBe('別的視窗改的')
    expect([...disk.keys()].filter(path => path.includes('.conflict-'))).toHaveLength(1)
  })

  it('兩邊剛好改成一樣的內容：不算衝突', async () => {
    const state: EditorTextSaveState = { content: '原文' }
    disk.set(NOTE, '同樣的內容')
    expect(await saveEditorText({ path: NOTE }, '同樣的內容', state)).toBeNull()
    expect(state.content).toBe('同樣的內容')
    expect([...disk.keys()]).toEqual([NOTE])
  })

  it('兩個視窗輪流存、每次都先拿到對方的新版本：都不會產生衝突副本', async () => {
    const a: EditorTextSaveState = { content: '原文' }
    const b: EditorTextSaveState = { content: '原文' }
    expect(await saveEditorText({ path: NOTE }, 'A1', a)).toBeNull()
    b.content = disk.get(NOTE)! // B 收到檔案變更後重新讀檔
    expect(await saveEditorText({ path: NOTE }, 'A1+B1', b)).toBeNull()
    expect(disk.get(NOTE)).toBe('A1+B1')
    expect([...disk.keys()]).toEqual([NOTE])
  })
})
