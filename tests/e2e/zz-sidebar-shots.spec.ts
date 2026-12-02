// 暫時截圖用（ALMNC-104），不 commit。
import { expect, test } from '@playwright/test'
import { setupTauriMock, waitForMainBoot } from './tauri-mock'
const OUT = process.env.SHOT_DIR!
const STYLE = process.env.SHOT_STYLE ?? 'compact'
const WIDTHS = (process.env.SHOT_WIDTHS ?? '240').split(',').map(Number)
for (const scheme of ['light', 'dark'] as const) {
  for (const width of WIDTHS) {
    test(`${STYLE}-${scheme}-${width}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      const mock = await setupTauriMock(page)
      mock.writeVaultFile('閱讀筆記/複利學習.md', '# 複利學習\n')
      mock.writeVaultFile('專案規劃.md', '# 專案規劃\n')
      await page.addInitScript(([w, s]) => {
        localStorage.setItem('almanac:left-sidebar-width', String(w))
        localStorage.setItem('almanac:left-sidebar-width-rail', String(Number(w) + 48))
        localStorage.setItem('almanac:sidebar-style', String(s))
      }, [width, STYLE] as const)
      if (process.env.SHOT_MANY) await page.addInitScript(() => { (window as any).__almanacAgentsDemo = Array.from({ length: 7 }, (_, i) => ({ id: String(i), name: ['Mia', '小秘', 'Alex', '研', 'Kai', 'Lu', 'Zoe'][i], role: 'secretary', enabled: true })) })
      await page.goto('/core/main')
      await waitForMainBoot(page)
      await page.waitForTimeout(800)
      await page.mouse.move(700, 500)
      await page.screenshot({ path: `${OUT}/${STYLE}-${scheme}-${width}.png`, clip: { x: 0, y: 0, width: Math.max(width + 48, 300) + 120, height: 860 } })
      expect(true).toBe(true)
    })
  }
}
