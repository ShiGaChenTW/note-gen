// Fork（almanac ALMNC-122.9）：背景作業集中顯示，失敗訊息停留到處理。
// 用 RSS 抓取當失敗來源：store.json 先放一個訂閱，假網路回 503；App 啟動時 RSS 排程補抓一次就會失敗。
// 驗：狀態列紅色常駐（超過舊 toast 的 5 秒也還在）→ 打開清單看到失敗項（說明、重試、前往設定、略過）→
// 略過後消失；另一條驗重試成功後失敗清掉、留下最後成功時間。
import { expect, test, type Page } from '@playwright/test'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'

const FEED_URL = 'https://e2e.example/background-ops.xml'
const FEED_NAME = '背景作業測試 feed'

let mock: TauriMockController
let pageErrors: Error[] = []
let feedUp = false

function rssXml() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>${FEED_NAME}</title><link>https://e2e.example/</link><description>E2E</description>
<item><title>第一篇</title><link>https://e2e.example/posts/1</link><guid>https://e2e.example/posts/1</guid><pubDate>Thu, 26 Nov 2026 01:00:00 GMT</pubDate><description>內文</description></item>
</channel></rss>`
}

function opsStatus(page: Page) {
  return page.locator('[data-background-ops-status]')
}

async function openOpsList(page: Page) {
  await opsStatus(page).click()
  const list = page.getByRole('dialog', { name: '背景作業' })
  await expect(list).toBeVisible()
  return list
}

test.beforeEach(async ({ page }) => {
  pageErrors = []
  feedUp = false
  page.on('pageerror', error => { pageErrors.push(error) })
  mock = await setupTauriMock(page)
  const now = Date.now()
  mock.setStoreKey('almanacRssFeeds', [{
    id: 'e2e-feed', url: FEED_URL, name: FEED_NAME, named: true, paused: false, createdAt: now - 60_000, seen: [],
  }])
  mock.setHttpHandler(request => {
    if (request.url !== FEED_URL) return null
    return feedUp
      ? { status: 200, headers: { 'content-type': 'application/rss+xml; charset=utf-8' }, body: rssXml() }
      : { status: 503, body: 'unavailable' }
  })
  await page.goto('/core/main')
  await waitForMainBoot(page)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.map(e => e.message).join('; ')}`).toHaveLength(0)
})

test('作業失敗：狀態列紅色常駐，清單看得到失敗項，按略過後消失', async ({ page }) => {
  const status = opsStatus(page)
  await expect(status).toHaveAttribute('data-background-ops-status', 'failed', { timeout: 30_000 })
  await expect(status).toHaveClass(/text-danger/)
  await expect(status).toContainText('1 項背景作業失敗')

  // 舊的失敗 toast 5 秒就消失；這裡等過 5 秒仍然常駐。
  await page.waitForTimeout(6_000)
  await expect(status).toHaveAttribute('data-background-ops-status', 'failed')

  const list = await openOpsList(page)
  const item = list.locator('[data-background-op="rss"]')
  await expect(item).toHaveAttribute('data-failed', 'true')
  await expect(item).toContainText('RSS 抓取')
  await expect(item).toContainText(FEED_NAME)
  await expect(item.getByRole('button', { name: '重試RSS 抓取' })).toBeVisible()
  await expect(item.getByRole('button', { name: '前往RSS 抓取的設定' })).toBeVisible()

  await item.getByRole('button', { name: '略過RSS 抓取的失敗' }).click()
  await expect(list.locator('[data-background-op="rss"][data-failed]')).toHaveCount(0)
  await expect(status).not.toHaveAttribute('data-background-ops-status', 'failed')
  await expect(status).not.toHaveClass(/text-danger/)
})

test('重試成功才清掉失敗，留下最後成功時間', async ({ page }) => {
  const status = opsStatus(page)
  await expect(status).toHaveAttribute('data-background-ops-status', 'failed', { timeout: 30_000 })

  const list = await openOpsList(page)
  const item = list.locator('[data-background-op="rss"]')
  feedUp = true
  await item.getByRole('button', { name: '重試RSS 抓取' }).click()

  await expect(item).not.toHaveAttribute('data-failed', 'true', { timeout: 30_000 })
  await expect(item).toContainText('最後成功')
  await expect(status).not.toHaveAttribute('data-background-ops-status', 'failed')
})

test('前往設定：關掉清單並打開設定', async ({ page }) => {
  await expect(opsStatus(page)).toHaveAttribute('data-background-ops-status', 'failed', { timeout: 30_000 })
  const list = await openOpsList(page)
  await list.getByRole('button', { name: '前往RSS 抓取的設定' }).click()
  await expect(page.getByRole('dialog', { name: '設定', exact: true })).toBeVisible()
  // 只是打開設定，失敗還在
  await page.keyboard.press('Escape')
  await expect(opsStatus(page)).toHaveAttribute('data-background-ops-status', 'failed')
})
