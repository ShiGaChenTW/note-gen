// Fork（almanac ALMNC-122.12）：獨立編輯視窗的 id 由筆記路徑推導（視窗 label 是 editor-<id>）。
import { describe, expect, it } from 'vitest'
import { editorWindowIdForPath } from './editor-windows'

describe('editorWindowIdForPath', () => {
  it('同一篇筆記永遠是同一個 id；斜線寫法不同也一樣', () => {
    expect(editorWindowIdForPath('/vault/日記/2026-12-04.md')).toBe(editorWindowIdForPath('/vault/日記/2026-12-04.md'))
    expect(editorWindowIdForPath('/vault//日記/2026-12-04.md')).toBe(editorWindowIdForPath('/vault/日記/2026-12-04.md'))
    expect(editorWindowIdForPath('C:\\vault\\a.md')).toBe(editorWindowIdForPath('C:/vault/a.md'))
  })

  it('不同筆記不同 id；只含 Tauri label 接受的安全字元', () => {
    const a = editorWindowIdForPath('/vault/甲.md')
    const b = editorWindowIdForPath('/vault/乙.md')
    expect(a).not.toBe(b)
    for (const id of [a, b, editorWindowIdForPath('/vault/a b/c:d?.md')]) {
      expect(`editor-${id}`).toMatch(/^editor-n-[A-Za-z0-9_-]*-?[0-9a-f]{8}$/)
    }
  })
})
