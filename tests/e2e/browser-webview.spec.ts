// Fork（almanac ALMNC-97.6）：瀏覽器分頁的原生 webview 疊在畫面最上層，不能跟著文件切換動畫，也蓋得住選單。
// mock 不會真的開 webview，只記下 browser_* 指令（mock.getBrowserCalls()），這裡檢查三種切換樣式各切 10 次後：
// - 瀏覽器分頁不在最前面時 webview 藏起來，回到最前面時顯示；
// - 每次顯示前最後送出的位置（browser_create／browser_set_bounds）都是同一個、動畫結束後的位置，而且在網址列下方；
// - A、C 展開疊卡、分頁右鍵選單打開時藏起來，關掉後還原。
import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type BrowserCall, type TauriMockController } from './tauri-mock'

let mock: TauriMockController
let pageErrors: Error[] = []

const BROWSER_TAB = {
  id: 'browser-e2e',
  path: 'browser://browser-e2e',
  name: 'example.com',
  isFolder: false,
  kind: 'browser',
  url: 'https://example.com/',
}
const NOTES = ['原子習慣', '番茄鐘'] as const
type Style = 'folder' | 'stack' | 'fan'
type Rect = { x: number; y: number; width: number; height: number }

async function openNote(page: Page, name: string) {
  const tree = page.getByRole('tree', { name: '筆記庫檔案' })
  const expand = page.getByRole('button', { name: '展開我的筆記', exact: true })
  await expect(tree.or(expand)).toBeVisible()
  if (await expand.isVisible()) await expand.click()
  const folder = tree.getByRole('treeitem', { name: '知識', exact: true })
  if ((await folder.getAttribute('aria-expanded')) === 'false') await folder.click()
  await tree.getByRole('treeitem', { name: new RegExp(`^${name}`) }).dblclick()
  await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue(name)
}

const boundsOf = (call: BrowserCall): Rect => ({
  x: call.args.x as number,
  y: call.args.y as number,
  width: call.args.width as number,
  height: call.args.height as number,
})
const isBounds = (call: BrowserCall) => call.cmd === 'browser_create' || call.cmd === 'browser_set_bounds'
const lastVisibility = () => {
  const last = mock.getBrowserCalls().filter(call => call.cmd === 'browser_set_visible').at(-1)
  return last ? last.args.visible === true : undefined
}

/**
 * 從第 since 筆指令起，每次顯示前最後送出的位置。
 * 開機時檔案樹還沒展開、編輯區比較寬，所以只看開始切換之後的紀錄。
 */
function shownBounds(since: number): Rect[] {
  let latest: Rect | null = null
  const shown: Rect[] = []
  mock.getBrowserCalls().forEach((call, index) => {
    if (isBounds(call)) latest = boundsOf(call)
    if (index >= since && call.cmd === 'browser_set_visible' && call.args.visible === true && latest) shown.push(latest)
  })
  return shown
}

/** 目前已記錄的指令數，當作「從這裡開始檢查」的起點。 */
const callCount = () => mock.getBrowserCalls().length

async function switchTo(page: Page, style: Style, name: RegExp) {
  if (style === 'folder') {
    await page.getByRole('tablist', { name: '已開啟的文件' }).getByRole('tab', { name }).click()
    return
  }
  await page.getByRole('button', { name: '展開疊卡' }).click()
  // 後面的卡只露出上方 24px 標題列，中央被前面那張蓋住
  await page.getByRole('button', { name }).click({ position: { x: 80, y: 12 } })
  // 點卡後動畫結束才自動收合
  await expect(page.getByRole('button', { name: '展開疊卡' })).toHaveAttribute('aria-expanded', 'false')
}

async function expectBrowserFront(page: Page, since: number) {
  await expect.poll(lastVisibility, { timeout: 5000 }).toBe(true)
  const shown = shownBounds(since)
  const final = shown.at(-1)!
  expect(shown.every(rect => JSON.stringify(rect) === JSON.stringify(final)), `所有顯示位置：${JSON.stringify(shown)}`).toBe(true)
  // 位置在網址列下方、在視窗裡
  const address = await page.getByRole('textbox', { name: '搜尋網頁或輸入網址…' }).boundingBox()
  const viewport = page.viewportSize()!
  expect(final.y).toBeGreaterThanOrEqual(address!.y + address!.height)
  expect(final.x + final.width).toBeLessThanOrEqual(viewport.width + 0.5)
  expect(final.y + final.height).toBeLessThanOrEqual(viewport.height + 0.5)
  expect(final.width).toBeGreaterThan(100)
  expect(final.height).toBeGreaterThan(100)
}

test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', error => { pageErrors.push(error) })
  mock = await setupTauriMock(page)
  for (const name of NOTES) mock.writeVaultFile(`知識/${name}.md`, `# ${name}\n\n${name}的內容。\n`)
  mock.setStoreKey('openTabs', [BROWSER_TAB])
  mock.setStoreKey('activeTabId', BROWSER_TAB.id)
  await page.setViewportSize({ width: 1400, height: 860 })
  await page.goto('/core/main')
  await waitForMainBoot(page)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toHaveLength(0)
})

for (const style of ['folder', 'stack', 'fan'] as const) {
  test(`樣式 ${style}：切換 10 次，瀏覽器不在最前面時藏起 webview，回來時在同一個位置顯示`, async ({ page }) => {
    await page.evaluate(value => localStorage.setItem('almanac:doc-switcher-style', value), style)
    await page.reload()
    await waitForMainBoot(page)
    for (const name of NOTES) await openNote(page, name)
    const since = callCount()

    const targets = ['example.com', '原子習慣', 'example.com', '番茄鐘', 'example.com', '原子習慣', '番茄鐘', 'example.com', '番茄鐘', 'example.com']
    for (const target of targets) {
      await switchTo(page, style, new RegExp(`^${target.replace('.', '\\.')}，`))
      if (target === 'example.com') {
        await expect(page.getByRole('textbox', { name: '搜尋網頁或輸入網址…' })).toBeVisible()
        await expectBrowserFront(page, since)
      } else {
        await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue(target)
        await expect.poll(lastVisibility, { timeout: 5000 }).toBe(false)
      }
    }
    // 換樣式要 reload，mock 的紀錄跨 reload 保留；只看開始切換之後：webview 最多建立一次（開機時沒建就在第一次切過去時建），之後不重建
    expect(mock.getBrowserCalls().slice(since).filter(call => call.cmd === 'browser_create').length).toBeLessThanOrEqual(1)
  })
}

for (const style of ['stack', 'fan'] as const) {
  test(`樣式 ${style}：展開疊卡時藏起 webview，收合後量完位置再顯示`, async ({ page }) => {
    await page.evaluate(value => localStorage.setItem('almanac:doc-switcher-style', value), style)
    await page.reload()
    await waitForMainBoot(page)
    for (const name of NOTES) await openNote(page, name)
    const since = callCount()
    await switchTo(page, style, /^example\.com，/)
    await expectBrowserFront(page, since)

    await page.getByRole('button', { name: '展開疊卡' }).click()
    await expect(page.getByRole('button', { name: '收合疊卡' })).toBeVisible()
    await expect.poll(lastVisibility).toBe(false)
    // 展開期間一直藏著
    await page.waitForTimeout(800)
    expect(lastVisibility()).toBe(false)

    await page.getByRole('button', { name: '收合疊卡' }).click()
    await expectBrowserFront(page, since)
  })
}

test('樣式 B：分頁右鍵選單打開時藏起 webview，關掉後還原', async ({ page }) => {
  for (const name of NOTES) await openNote(page, name)
  const tabs = page.getByRole('tablist', { name: '已開啟的文件' })
  const since = callCount()
  await tabs.getByRole('tab', { name: /^example\.com，/ }).click()
  await expectBrowserFront(page, since)

  await tabs.getByRole('tab', { name: /^example\.com，/ }).click({ button: 'right' })
  await expect(page.getByRole('menu')).toBeVisible()
  await expect.poll(lastVisibility).toBe(false)

  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toBeHidden()
  await expectBrowserFront(page, since)
})
