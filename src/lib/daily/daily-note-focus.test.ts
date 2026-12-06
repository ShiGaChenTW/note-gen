// Fork（almanac ALMNC-111.4）：setFocusItem 寫入唯一要務／三件 MIT，寫完要能被 parseDailyNote 讀回來。
import { describe, expect, it } from 'vitest'
import { parseDailyNote, setFocusItem } from './daily-note'

const NOTE = [
  '# 20261206',
  '## 早晨',
  '### 唯一要務',
  '',
  '- [ ] 交出規格 📅 2026-12-06',
  '',
  '### 三件 MIT',
  '- [ ] 🔴 寫測試',
  '- [x] 🟡 回信',
  '- ',
  '',
  '## 捕捉軌',
  '- 想法',
].join('\n')

describe('setFocusItem', () => {
  it('換掉唯一要務的文字，勾選框照舊，其他行不動', () => {
    const next = setFocusItem(NOTE, { kind: 'oneThing' }, '  完成 V3 日誌焦點 ')
    expect(next.split('\n')[4]).toBe('- [ ] 完成 V3 日誌焦點')
    expect(next.split('\n').filter((_, i) => i !== 4)).toEqual(NOTE.split('\n').filter((_, i) => i !== 4))
    expect(parseDailyNote(next).oneThing?.text).toBe('完成 V3 日誌焦點')
  })

  it('文字沒變時回傳原內容', () => {
    expect(setFocusItem(NOTE, { kind: 'mit', index: 0 }, '寫測試')).toBe(NOTE)
  })

  it('改 MIT 保留優先序與完成狀態', () => {
    const next = setFocusItem(NOTE, { kind: 'mit', index: 1 }, '回覆 PR')
    expect(next.split('\n')[8]).toBe('- [x] 🟡 回覆 PR')
    const mits = parseDailyNote(next).mits
    expect(mits.map(mit => [mit.text, mit.done, mit.priority])).toEqual([['寫測試', false, 3], ['回覆 PR', true, 2]])
  })

  it('第三件 MIT 填進空的佔位條列，寫成任務行', () => {
    const next = setFocusItem(NOTE, { kind: 'mit', index: 2 }, '散步')
    expect(next.split('\n')[9]).toBe('- [ ] 散步')
    expect(parseDailyNote(next).mits.map(mit => mit.text)).toEqual(['寫測試', '回信', '散步'])
  })

  it('沒有佔位時接在條列最後', () => {
    const note = '### 三件 MIT\n- [ ] 一\n\n## 捕捉軌\n'
    expect(setFocusItem(note, { kind: 'mit', index: 1 }, '二')).toBe('### 三件 MIT\n- [ ] 一\n- [ ] 二\n\n## 捕捉軌\n')
  })

  it('標題下沒有條列時插在標題下一行', () => {
    const note = '### 唯一要務\n### 三件 MIT\n'
    expect(setFocusItem(note, { kind: 'oneThing' }, '專心')).toBe('### 唯一要務\n- [ ] 專心\n### 三件 MIT\n')
  })

  it('清空：只留前綴，解析時當成沒填', () => {
    const next = setFocusItem(NOTE, { kind: 'oneThing' }, '')
    expect(next.split('\n')[4]).toBe('- [ ] ')
    expect(parseDailyNote(next).oneThing).toBeNull()
  })

  it('沒有那個標題時補在檔尾的標記之前，沿用 CRLF', () => {
    const note = '# 20261206\r\n\r\n週日。\r\nmorning:: done\r\n'
    const next = setFocusItem(note, { kind: 'mit', index: 0 }, '寫測試')
    expect(next).toBe('# 20261206\r\n\r\n週日。\r\n\r\n### 三件 MIT\r\n- [ ] 寫測試\r\n\r\nmorning:: done\r\n')
    expect(parseDailyNote(next).mits.map(mit => mit.text)).toEqual(['寫測試'])
    expect(parseDailyNote(next).morning).toBe(true)
  })

  it('沒有標題又沒填文字時不改', () => {
    expect(setFocusItem('# 空\n', { kind: 'oneThing' }, '  ')).toBe('# 空\n')
  })
})
