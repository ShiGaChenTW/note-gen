// almanac ALMNC-111.7：系統匣記錄動作打開新增資料源（類型預選）。ALMNC-111.9：Classic 已移除。
import { describe, expect, it } from 'vitest'
import { trayRecordOpen } from './tray-record-routing'

const cases: Array<[action: string, type: string]> = [
  ['record-audio', 'recording'],
  ['record-screenshot', 'scan'],
  ['screenshot', 'scan'],
  ['record-text', 'text'],
  ['text', 'text'],
  ['record-link', 'link'],
  ['link', 'link'],
  ['record-image', 'image'],
  ['record-file', 'file'],
  ['record-todo', 'todo'],
]

describe('trayRecordOpen', () => {
  it.each(cases)('opens add-source with %s preselected as %s in the new UI', (action, type) => {
    expect(trayRecordOpen(action)).toEqual({ event: 'unified-record-open', payload: { type, target: 'source' } })
  })

  it.each(['new-note', 'new-folder', 'pin-window', 'pin', 'show-main', 'settings', 'quit', '', 'toString', '__proto__'])(
    'leaves non-record action %j to the caller',
    (action) => {
      expect(trayRecordOpen(action)).toBeNull()
    },
  )
})
