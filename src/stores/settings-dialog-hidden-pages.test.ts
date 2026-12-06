// almanac ALMNC-83.1、83.3、83.4：設定頁隱藏清單與選單名稱。
import { describe, expect, it } from 'vitest'
import { PROMPT_LIBRARY_ENABLED } from '@/lib/prompt-library/feature'
import {
  disabledSettingSections,
  isSettingSectionVisible,
  settingSectionTitleKey,
} from './settings-dialog'
import en from '../../messages/en.json'
import zh from '../../messages/zh.json'
import zhTW from '../../messages/zh-TW.json'

describe('settings pages hidden by ALMNC-83 (83.1 / 83.3 / 83.4)', () => {
  it('hides record and template (ALMNC-83.4)', () => {
    for (const section of ['record', 'template']) {
      expect(isSettingSectionVisible(section)).toBe(false)
    }
  })

  it('hides the prompt page while the prompt library is off (ALMNC-83.3)', () => {
    expect(PROMPT_LIBRARY_ENABLED).toBe(false)
    expect(disabledSettingSections).toContain('prompt')
    expect(isSettingSectionVisible('prompt')).toBe(false)
  })

  it('keeps the rag page and names it 語意檢索 (ALMNC-83.1)', () => {
    expect(isSettingSectionVisible('rag')).toBe(true)
    expect(settingSectionTitleKey('rag')).toBe('rag.semanticTitle')
    expect(settingSectionTitleKey('ai')).toBe('ai.menuTitle')
    expect(settingSectionTitleKey('editor')).toBe('editor.title')
    expect(zhTW.settings.rag.semanticTitle).toBe('語意檢索')
    expect(en.settings.rag.semanticTitle).toBe('Semantic search')
    expect(zh.settings.rag.semanticTitle).toBe('语义检索')
  })

  it('keeps LLM Wiki out of the new-UI semantic search copy (ALMNC-83.1)', () => {
    for (const messages of [zhTW, en, zh]) {
      const rag = messages.settings.rag
      for (const text of [rag.semanticTitle, rag.semanticDesc, rag.semanticCardDescription, rag.semanticChatDescription]) {
        expect(text).not.toMatch(/wiki|知識庫|知识库/i)
      }
    }
  })
})
