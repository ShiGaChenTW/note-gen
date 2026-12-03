import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

// Fork（almanac ALMNC-122.3）：V3 側欄與右欄之間的分隔線可用鍵盤調寬，aria 值以 px 表示，右欄保底 480px。

let mock: TauriMockController
let pageErrors: Error[] = []

test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', error => pageErrors.push(error))
  mock = await setupTauriMock(page)
  await page.goto('/core/main')
  await waitForMainBoot(page)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toHaveLength(0)
})

function sidebarSeparator(page: Page) {
  return page.getByRole('separator', { name: '調整側欄寬度' })
}

const storedWidth = (page: Page) => page.evaluate(() => localStorage.getItem('almanac:left-sidebar-width'))

test('分隔線可用鍵盤調寬，Home／End 到 200／400px，寬度存起來', async ({ page }) => {
  const separator = sidebarSeparator(page)
  await expect(separator).toBeVisible()
  await expect(separator).toHaveAttribute('aria-orientation', 'vertical')
  await expect(separator).toHaveAttribute('aria-valuemin', '200')
  await expect(separator).toHaveAttribute('aria-valuemax', '400')
  // 初始寬度依版面而定（約 240px），只檢查是 px 而不是函式庫的百分比
  await expect.poll(async () => Number(await separator.getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(200)

  // 鍵盤聚焦時有 2px 焦點外框
  await page.keyboard.press('Shift')
  await separator.focus()
  await expect(separator).toBeFocused()
  expect(await separator.evaluate(el => getComputedStyle(el).outlineWidth)).toBe('2px')

  await page.keyboard.press('Home')
  await expect(separator).toHaveAttribute('aria-valuenow', '200')
  await expect.poll(() => storedWidth(page)).toBe('200')
  await page.keyboard.press('ArrowLeft')
  await expect(separator).toHaveAttribute('aria-valuenow', '200')

  // 分隔線真的跟著移動（側欄寬 200px）
  const box = await separator.boundingBox()
  expect(Math.round(box!.x)).toBeGreaterThanOrEqual(199)
  expect(Math.round(box!.x)).toBeLessThanOrEqual(201)

  await page.keyboard.press('ArrowRight')
  await expect(separator).toHaveAttribute('aria-valuenow', '216')
  await expect.poll(() => storedWidth(page)).toBe('216')

  await page.keyboard.press('End')
  await expect(separator).toHaveAttribute('aria-valuenow', '400')
  await expect.poll(() => storedWidth(page)).toBe('400')
  await page.keyboard.press('ArrowRight')
  await expect(separator).toHaveAttribute('aria-valuenow', '400')
})

test('窄視窗時側欄上限往下壓，右欄至少留 480px；視窗造成的變窄不存，拖曳才存', async ({ page }) => {
  const separator = sidebarSeparator(page)
  await separator.focus()
  await page.keyboard.press('End')
  await expect(separator).toHaveAttribute('aria-valuenow', '400')
  await expect.poll(() => storedWidth(page)).toBe('400')

  // 視窗縮窄：側欄被壓窄（不超過 760 - 480 = 280px），但存的寬度仍是使用者選的 400px
  await page.setViewportSize({ width: 760, height: 860 })
  // 上限＝視窗寬扣掉右欄保底（480px）與中、右面板百分比最小寬度中較大者；760px 時約 208px，不會超過 280px
  await expect.poll(async () => Number(await separator.getAttribute('aria-valuemax'))).toBeLessThanOrEqual(280)
  const max = await separator.getAttribute('aria-valuemax')
  expect(Number(max)).toBeGreaterThanOrEqual(200)
  await expect.poll(async () => Number(await separator.getAttribute('aria-valuenow'))).toBeLessThanOrEqual(Number(max))
  expect(await storedWidth(page)).toBe('400')
  // 窄視窗下 End 到得了 aria-valuemax，而且就停在那裡；側欄已被壓在上限時按 End 寬度沒變，不覆寫使用者存的 400px
  await page.keyboard.press('End')
  await expect(separator).toHaveAttribute('aria-valuenow', max!)
  expect(await storedWidth(page)).toBe('400')
  const box = await separator.boundingBox()
  expect(760 - (box!.x + box!.width)).toBeGreaterThanOrEqual(479)

  // 拖曳也受同一個上限限制
  await page.mouse.move(box!.x + box!.width / 2, 400)
  await page.mouse.down()
  await page.mouse.move(box!.x + 200, 400, { steps: 5 })
  await page.mouse.up()
  const after = await separator.boundingBox()
  expect(760 - (after!.x + after!.width)).toBeGreaterThanOrEqual(479)

  // 往左拖是使用者操作，寬度要存
  await page.mouse.move(after!.x + after!.width / 2, 400)
  await page.mouse.down()
  await page.mouse.move(after!.x - 40, 400, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => Number(await storedWidth(page))).toBeLessThanOrEqual(Number(max))
  await expect.poll(async () => Number(await storedWidth(page))).toBeGreaterThanOrEqual(200)
})

// Fork（almanac ALMNC-122.13）：首頁覆蓋層（z-30）不擋分隔線；從分隔線右側（覆蓋層那邊）按下也能拖。
for (const width of [1360, 760]) {
  test(`首頁時從分隔線右側開始拖曳也能調寬（${width}px）`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 })
    await expect(page.getByTestId('overview')).toBeVisible()
    const separator = sidebarSeparator(page)
    await expect(separator).toBeVisible()
    await separator.focus()
    await page.keyboard.press('End')
    const max = Number(await separator.getAttribute('aria-valuemax'))
    await expect(separator).toHaveAttribute('aria-valuenow', String(max))
    const box = (await separator.boundingBox())!
    // 分隔線本身就在最上層，點得到的是它而不是覆蓋層
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.getAttribute('aria-label') ?? null, [box.x + box.width / 2, 400])
    expect(hit).toBe('調整側欄寬度')

    await page.mouse.move(box.x + box.width + 1, 400)
    await page.mouse.down()
    await page.mouse.move(box.x - 40, 400, { steps: 5 })
    await page.mouse.up()
    // 往左拖 40px 以上：寬度變窄，但不低於 200px（760px 時上限 208px，只能拖到 200px）
    const expected = Math.max(200, max - 40)
    await expect.poll(async () => Number(await separator.getAttribute('aria-valuenow'))).toBeLessThanOrEqual(expected + 1)
    await expect.poll(async () => Number(await storedWidth(page))).toBeLessThanOrEqual(expected + 1)
    expect(Number(await storedWidth(page))).toBeGreaterThanOrEqual(200)
  })
}
