// Fork（almanac 命令面板評審）：⌘K 面板文字對比（jsdom 算不出 Tailwind 的顏色，改在真瀏覽器量）。
// placeholder 曾因為同特異性的 v3:placeholder:text-faint 蓋掉 muted-ink，只有 3.6:1；這裡量實際算出來的顏色。
import { expect, test, type Locator, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

let mock: TauriMockController
let pageErrors: Error[] = []

test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', error => { pageErrors.push(error) })
  mock = await setupTauriMock(page)
  await page.goto('/core/main')
  await waitForMainBoot(page)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toHaveLength(0)
})

type Rgb = [number, number, number]

function parseRgb(value: string): Rgb {
  const parts = value.match(/[\d.]+/g)?.map(Number) ?? []
  expect(parts.length, `無法解析顏色 ${value}`).toBeGreaterThanOrEqual(3)
  // 半透明的顏色要疊色才算得準；這裡只接受不透明的值，免得量到透明背景卻誤判通過
  expect(parts[3] ?? 1, `顏色不是不透明的：${value}`).toBe(1)
  return [parts[0], parts[1], parts[2]]
}

function luminance([r, g, b]: Rgb): number {
  const channel = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

async function openPalette(page: Page): Promise<Locator> {
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog', { name: '命令面板' })
  await expect(palette).toBeVisible()
  return palette
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(scheme === 'light' ? '淺色' : '深色', () => {
    test.use({ colorScheme: scheme })

    test('命令面板 placeholder 對比達 4.5:1', async ({ page }) => {
      await expect
        .poll(() => page.evaluate(() => document.documentElement.classList.contains('dark')))
        .toBe(scheme === 'dark')
      const palette = await openPalette(page)
      const background = parseRgb(await palette.evaluate(element => getComputedStyle(element).backgroundColor))
      const placeholder = parseRgb(await palette.getByRole('combobox').evaluate(element => getComputedStyle(element, '::placeholder').color))
      const ratio = contrast(placeholder, background)
      test.info().annotations.push({ type: 'contrast', description: `${placeholder.join(',')} on ${background.join(',')} = ${ratio.toFixed(2)}` })
      expect(ratio).toBeGreaterThanOrEqual(4.5)
    })
  })
}
