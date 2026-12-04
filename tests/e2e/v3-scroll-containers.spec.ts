// Fork（almanac ALMNC-122.2）：V3 外框不捲動，各區自帶捲動容器。
// 每個主頁面在內容最深處塞一塊很高的探針，讓內容一定要捲；用滑鼠滾輪與 scrollIntoView 捲到底之後檢查：
// - 頂列（48px）貼在視窗頂端、狀態列貼在視窗底端，都還看得到；頁首（h1）也還在畫面內。
// - document.scrollingElement、頁面外框（region 本身）與它的所有祖先 scrollTop 都是 0。
// - 從探針往上只有一層真的在捲（scrollLayersOf），沒有巢狀雙捲軸。
import { expect, test, type Locator, type Page } from '@playwright/test'
import { scrollLayersOf } from '../../src/lib/scroll-layers'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

let mock: TauriMockController
let pageErrors: Error[] = []

const DAILY = '20 Journal/21 Daily'

test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', error => { pageErrors.push(error) })
  mock = await setupTauriMock(page, { fsWatch: true })
  // 一些真資料：日誌清單與待辦事項不是空的
  for (let day = 1; day <= 12; day++) {
    const key = `202611${String(day).padStart(2, '0')}`
    mock.writeVaultFile(`${DAILY}/${key}.md`, `# ${key}\n\n- [ ] 第 ${day} 天的待辦\n`)
  }
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/core/main')
  await waitForMainBoot(page)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toHaveLength(0)
})

async function openPage(page: Page, name: string): Promise<Locator> {
  await page.getByRole('navigation', { name: '主要導覽' }).getByRole('button', { name: new RegExp(`^${name}`) }).click()
  const region = page.getByRole('region', { name, exact: true })
  await expect(region.getByRole('heading', { level: 1 }).first()).toBeVisible()
  return region
}

/** 在 host 最後面塞一塊 4000px 高的探針，底部有個標記；li 容器（清單）用 li 包。 */
async function injectProbe(host: Locator): Promise<Locator> {
  await host.first().evaluate(element => {
    const probe = document.createElement(element.tagName === 'UL' || element.tagName === 'OL' ? 'li' : 'div')
    probe.setAttribute('data-testid', 'scroll-probe')
    probe.style.height = '4000px'
    probe.style.flexShrink = '0'
    probe.style.position = 'relative'
    const end = document.createElement('span')
    end.setAttribute('data-testid', 'scroll-probe-end')
    end.textContent = 'end'
    end.style.position = 'absolute'
    end.style.bottom = '0'
    probe.append(end)
    element.append(probe)
  })
  return host.page().getByTestId('scroll-probe-end')
}

async function scrollToBottomAndCheck(page: Page, region: Locator, host: Locator, { headerFixed = true } = {}) {
  const end = await injectProbe(host)
  const viewport = page.viewportSize()!

  // 滑鼠滾輪捲到底，再用 scrollIntoView（會捲動所有祖先）把底部標記帶進畫面
  const probeBox = await page.getByTestId('scroll-probe').boundingBox()
  if (probeBox) await page.mouse.move(probeBox.x + Math.min(probeBox.width / 2, 40), Math.min(Math.max(probeBox.y, 100), viewport.height - 100))
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 2000)
  await end.scrollIntoViewIfNeeded()
  await end.evaluate(element => element.scrollIntoView({ block: 'end' }))
  await expect(end).toBeInViewport()

  // 只有一層在捲，而且它真的捲下去了；外框與 document 不在其中
  const layers = await end.evaluate(scrollLayersOf)
  expect(layers, JSON.stringify(layers)).toHaveLength(1)
  expect(layers[0].label).not.toBe('document')
  expect(layers[0].scrollTop).toBeGreaterThan(0)

  // 頁面外框（region）與所有祖先都沒有被捲動
  const frameScroll = await region.evaluate(element => {
    const moved: string[] = []
    for (let node: Element | null = element; node; node = node.parentElement) {
      if (node.scrollTop !== 0) moved.push(`${node.tagName.toLowerCase()}:${node.scrollTop}`)
    }
    const root = document.scrollingElement
    if (root && root.scrollTop !== 0) moved.push(`document:${root.scrollTop}`)
    return moved
  })
  expect(frameScroll).toEqual([])

  // 頂列貼在視窗頂端、狀態列貼在視窗底端
  const topBar = page.locator('[data-v3-top-bar]')
  await expect(topBar).toBeVisible()
  const topBox = await topBar.boundingBox()
  expect(topBox?.y).toBe(0)
  expect(topBox?.height).toBe(48)

  const statusBar = page.locator('footer.bg-statusbar')
  await expect(statusBar).toBeVisible()
  const statusBox = await statusBar.boundingBox()
  expect(Math.round((statusBox?.y ?? 0) + (statusBox?.height ?? 0))).toBe(viewport.height)

  // 頁首（h1）還在畫面內；總覽的問候語是內容的一部分，跟著內容捲走（headerFixed: false）
  if (headerFixed) await expect(region.getByRole('heading', { level: 1 }).first()).toBeInViewport()
}

test('總覽：捲到底後頂列、狀態列固定，只有內容區在捲（問候語屬於內容，跟著捲）', async ({ page }) => {
  const region = await openPage(page, '總覽')
  await scrollToBottomAndCheck(page, region, region.getByTestId('overview'), { headerFixed: false })
})

test('工作台：審核清單捲到底，頁首、分頁與狀態列不動', async ({ page }) => {
  const region = await openPage(page, '工作台')
  await scrollToBottomAndCheck(page, region, region.getByTestId('review-list').or(region.getByTestId('review-empty')))
  // 底部的鍵位提示列固定在工作台底部
  await expect(region.getByTestId('review-keys')).toBeInViewport()
})

test('日誌：日誌清單自己捲，旁邊的編輯器與外框不動', async ({ page }) => {
  const region = await openPage(page, '日誌')
  await scrollToBottomAndCheck(page, region, region.getByRole('list', { name: '日誌清單' }))
})

test('待辦事項：清單捲到底，頂列與狀態列仍可見', async ({ page }) => {
  const region = await openPage(page, '待辦事項')
  await scrollToBottomAndCheck(page, region, region.getByTestId('todos'))
})

test('知識：右側內容區捲到底，領域清單與頁首不動', async ({ page }) => {
  const region = await openPage(page, '知識')
  const content = region.locator('nav[aria-label="領域清單"] + div > div')
  await scrollToBottomAndCheck(page, region, content)
  await expect(region.getByRole('navigation', { name: '領域清單' })).toBeInViewport()
})

test('行事曆：格線區自己捲，頁首與狀態列不動', async ({ page }) => {
  const region = await openPage(page, '行事曆')
  await scrollToBottomAndCheck(page, region, region.getByRole('region', { name: '行事曆與待辦事項' }))
})
