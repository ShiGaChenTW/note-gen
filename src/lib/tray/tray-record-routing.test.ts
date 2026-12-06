// almanac ALMNC-111.7：系統匣記錄動作在新介面打開新增資料源（類型預選），classic 照舊打開記錄對話框。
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
    expect(trayRecordOpen(action, true)).toEqual({ event: 'unified-record-open', payload: { type, target: 'source' } })
  })

  it.each(cases)('keeps classic %s opening the record dialog as %s (no source target)', (action, type) => {
    const routed = trayRecordOpen(action, false)
    expect(routed).toEqual({ event: 'unified-record-open', payload: { type } })
    expect(routed?.payload).not.toHaveProperty('target')
  })

  it.each(['new-note', 'new-folder', 'pin-window', 'pin', 'show-main', 'settings', 'quit', '', 'toString', '__proto__'])(
    'leaves non-record action %j to the caller in both UIs',
    (action) => {
      expect(trayRecordOpen(action, true)).toBeNull()
      expect(trayRecordOpen(action, false)).toBeNull()
    },
  )
})
