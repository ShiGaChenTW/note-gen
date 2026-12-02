import { describe, expect, it } from 'vitest'
import { renderV3, screen } from '@/test/render-v3'
import { SettingAbout } from './setting-about'

describe('SettingAbout', () => {
  it('顯示更新檢查已停用，且沒有上游更新入口', () => {
    renderV3(<SettingAbout id="about" />)

    expect(screen.getByText('此版本已停用更新檢查。')).toBeVisible()
    expect(screen.queryByRole('button', { name: '檢查更新' })).not.toBeInTheDocument()
  })

  it.each([
    ['zh-TW', '原始碼'],
    ['zh', '源代码'],
    ['en', 'Source code'],
  ] as const)('顯示 %s 語系的 GPL 授權、fork 原始碼及上游署名', (locale, sourceLabel) => {
    renderV3(<SettingAbout id="about" />, { locale })

    expect(screen.getByRole('link', { name: 'GPL-3.0' })).toHaveAttribute(
      'href',
      'https://github.com/ShiGaChenTW/note-gen/blob/dev/LICENSE',
    )
    expect(screen.getByRole('link', { name: sourceLabel })).toHaveAttribute(
      'href',
      'https://github.com/ShiGaChenTW/note-gen',
    )
    expect(screen.getByText(/Almanac Notes.*codexu\/note-gen/)).toBeVisible()
  })
})
