import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

let mock: TauriMockController
let pageErrors: Error[]

test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', error => pageErrors.push(error))
  mock = await setupTauriMock(page)
  mock.setStoreKey('outlinePlacement', 'editor')
  mock.writeVaultFile('排版測試筆記.md', '## 觀察\n\n工具列、大綱和筆記標題各有自己的空間。\n\n## 核對\n\n拖曳大綱後仍可繼續編輯。\n')
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors).toEqual([])
})

async function openNote(page: Page, { width, position, open, scheme }: {
  width: number
  position: 'left' | 'right'
  open: boolean
  scheme: 'light' | 'dark'
}) {
  await page.emulateMedia({ colorScheme: scheme })
  await page.setViewportSize({ width, height: 860 })
  mock.setStoreKey('outlinePosition', position)
  mock.setStoreKey('enableOutline', open)
  await page.goto('/core/main')
  await waitForMainBoot(page)
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(scheme === 'dark')

  const tree = page.getByRole('tree', { name: '筆記庫檔案' })
  const expand = page.getByRole('button', { name: '展開我的筆記', exact: true })
  await expect(tree.or(expand)).toBeVisible()
  if (await expand.isVisible()) await expand.click()
  await tree.getByRole('treeitem', { name: /^排版測試筆記/ }).dblclick()
  const title = page.getByRole('textbox', { name: '標題', exact: true })
  await expect(title).toHaveValue('排版測試筆記')
  const toolbar = page.getByRole('toolbar', { name: '筆記工具列' })
  await expect(toolbar).toBeVisible()
  return {
    title,
    toolbar,
    titleBar: page.getByTestId('editor-title-bar'),
    heading: page.getByRole('heading', { name: /^觀察/ }),
    outlineButton: toolbar.getByRole('button', { name: /^(開啟|關閉)大綱/ }),
    handle: page.getByRole('separator', { name: '拖曳調整大綱寬度' }),
    search: page.getByRole('textbox', { name: '搜尋標題', exact: true }),
    more: toolbar.getByRole('button', { name: '更多', exact: true }),
  }
}

// ALMNC-120.6：工具列併進筆記標題列——標題在左、工具列在右，兩者垂直方向重疊（同一列）。
async function expectSameRow(title: Locator, toolbar: Locator) {
  await expect(title).toBeVisible()
  await expect(toolbar).toBeVisible()
  await expect.poll(async () => {
    const a = (await title.boundingBox())!
    const b = (await toolbar.boundingBox())!
    const overlap = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
    return overlap > 0 && a.x + a.width <= b.x
  }).toBe(true)
}

// 大綱（把手、搜尋框）從標題列下方開始，不和標題列重疊。
async function expectBelow(titleBar: Locator, ...targets: Locator[]) {
  for (const target of targets) {
    await expect(target).toBeVisible()
    await expect.poll(async () => {
      const bar = (await titleBar.boundingBox())!
      const box = (await target.boundingBox())!
      return bar.y + bar.height - box.y
    }).toBeLessThanOrEqual(0)
  }
}

async function expectInMoreMenu(page: Page, more: Locator, name: string) {
  await more.click()
  await expect(page.getByRole('menuitem', { name, exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
}

async function capture(page: Page, testInfo: TestInfo, name: string) {
  await page.mouse.move(0, 0)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: testInfo.outputPath(name), animations: 'disabled' })
}

test('淺色寬窗：標題與工具列同一列，右側大綱從標題列下方開始', async ({ page }, testInfo) => {
  const { toolbar, titleBar, heading, handle, search, title, more } = await openNote(page, {
    width: 1800, position: 'right', open: true, scheme: 'light',
  })
  await expectInMoreMenu(page, more, '版本歷史')
  await expect(search).toBeEnabled()
  await capture(page, testInfo, 'right-outline-light-1800.png')
  await expectSameRow(title, toolbar)
  await expectBelow(titleBar, handle, search, heading)
  expect((await search.boundingBox())!.x).toBeGreaterThan((await heading.boundingBox())!.x)
})

test('深色窄窗透過工具列的「大綱」開關右側大綱，拖曳後工具列仍可操作', async ({ page }, testInfo) => {
  const { toolbar, titleBar, outlineButton, handle, search, title } = await openNote(page, {
    width: 900, position: 'right', open: false, scheme: 'dark',
  })

  await expectSameRow(title, toolbar)
  await expect(handle).toBeHidden()
  await expect(outlineButton).toHaveAttribute('aria-pressed', 'false')
  await outlineButton.click()
  await expect(outlineButton).toHaveAttribute('aria-pressed', 'true')
  await expectSameRow(title, toolbar)
  await expectBelow(titleBar, handle, search)

  const width = Number(await handle.getAttribute('aria-valuenow'))
  const box = (await handle.boundingBox())!
  // 右側大綱的把手只有右半部在面板內。
  const startX = box.x + box.width * 0.75
  const startY = box.y + 16
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX - 32, startY, { steps: 4 })
  await page.mouse.up()
  await expect(handle).toHaveAttribute('aria-valuenow', String(width + 32))
  await expectSameRow(title, toolbar)
  await expectBelow(titleBar, handle, search)
  await capture(page, testInfo, 'right-outline-dark-900.png')

  await expect(outlineButton).toHaveAttribute('aria-pressed', 'true')
  await outlineButton.click()
  await expect(search).toBeHidden()
  await expect(outlineButton).toHaveAttribute('aria-pressed', 'false')
  await expectSameRow(title, toolbar)
})

test('左側大綱開啟時，寬窗與窄窗的工具列都把次要操作放在「更多」', async ({ page }) => {
  const { toolbar, titleBar, heading, handle, search, title, more } = await openNote(page, {
    width: 1800, position: 'left', open: true, scheme: 'light',
  })
  await expectInMoreMenu(page, more, '版本歷史')
  await expectSameRow(title, toolbar)
  await expectBelow(titleBar, handle, search, heading)
  expect((await search.boundingBox())!.x).toBeLessThan((await heading.boundingBox())!.x)

  await page.setViewportSize({ width: 900, height: 860 })
  await expectInMoreMenu(page, more, '版本歷史')
  await expectSameRow(title, toolbar)
  await expectBelow(titleBar, handle, search)
})

for (const position of ['left', 'right'] as const) {
  test(`classic ${position} 大綱維持原有間距且沒有 V3 工具列與標題欄`, async ({ page }, testInfo) => {
    mock.setStoreKey('almanacUiMode', 'classic')
    mock.setStoreKey('outlinePosition', position)
    mock.setStoreKey('enableOutline', false)
    await page.addInitScript(() => localStorage.setItem('almanacUiMode', 'classic'))
    await page.goto('/core/main')
    // classic 沒有 V3 的主導覽與標題欄，waitForMainBoot 不適用；改等檔案樹出現。
    const note = page.getByRole('treeitem', { name: '排版測試筆記.md', exact: true })
    await expect(note).toBeVisible()
    await note.dblclick()
    await expect(page.getByRole('heading', { name: /^觀察/ })).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.ui)).toBe('classic')
    await expect(page.getByRole('toolbar', { name: '筆記工具列' })).toHaveCount(0)
    await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: '大綱', exact: true }).click()
    const search = page.getByRole('textbox', { name: '搜尋標題', exact: true })
    const handle = page.getByRole('separator', { name: '拖曳調整大綱寬度' })
    await expect(search).toBeEnabled()
    await expect(handle).toBeVisible()
    // Classic 原有搜尋框距離面板頂端 8px，不應保留 V3 浮動工具列的 40px 空間。
    await expect.poll(async () => (await search.boundingBox())!.y - (await handle.boundingBox())!.y).toBe(8)
    await capture(page, testInfo, `classic-${position}.png`)
    console.log(`classic ${position}: search offset = 8px, V3 toolbar/title absent`)
  })
}

test('手機版筆記仍從標題列打開大綱抽屜', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  mock.setStoreKey('enableOutline', false)
  await page.goto('/mobile/writing')
  await page.getByRole('button', { name: /^排版測試筆記\.md 僅本機/ }).click()
  await expect(page.getByRole('heading', { name: /^觀察/ })).toBeVisible()
  await expect(page.getByRole('toolbar', { name: '筆記工具列' })).toHaveCount(0)
  await page.getByRole('button', { name: '開啟大綱', exact: true }).click()
  const drawer = page.getByRole('dialog', { name: '大綱' })
  await expect(page.getByRole('separator', { name: '拖曳調整大綱寬度' })).toHaveCount(0)
  await expect(drawer.getByRole('textbox', { name: '搜尋標題', exact: true })).toBeEnabled()
})
