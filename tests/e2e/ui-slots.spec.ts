// Fork（almanac ALMNC-110.1）：可自訂區塊（OpenUI 插槽）。預設關閉看不到 → 開旗標後總覽與領域頁出現預設內容 →
// 寫入自訂內容與壞的 .openui → 壞的只讓那一塊顯示錯誤與「回到預設」，其他畫面不受影響 → 回到預設 → 關旗標後插槽消失。
import { expect, test, type Page } from '@playwright/test'
import { buildResearchVaultFiles } from '../research-map-fixture'
import { setupTauriMock, waitForMainBoot, type TauriMockController } from './tauri-mock'
import { openOrganize } from './open-organize'

const FLAG = '可自訂區塊（實驗）'
const OVERVIEW_SLOT = '總覽自訂區塊'
const DOMAIN_SLOT = '領域總覽自訂區塊'
const OVERVIEW_DEFAULT = '這一塊可以自訂：之後對夥伴說一句話，就能換成你想在總覽看到的內容。'
const DOMAIN_DEFAULT = '這一塊可以自訂：之後對夥伴說一句話，就能在每個領域頁加上你想看的內容。'
const encode = (source: string) => `]]>openui:content?version=1\n${source}\n]]>openui:end`

let mock: TauriMockController
let pageErrors: string[] = []
let missingMessages: string[] = []
let openUiRequests: string[] = []

test.beforeEach(async ({ page }) => {
  pageErrors = []
  missingMessages = []
  openUiRequests = []
  page.on('pageerror', error => pageErrors.push(error.message))
  page.on('console', message => { if (/MISSING_MESSAGE/.test(message.text())) missingMessages.push(message.text()) })
  page.on('request', request => {
    if (/openui\.com|thesys\.dev|dgoeivjus9jfp\.cloudfront\.net|\/npm\/@openuidev/.test(request.url())) openUiRequests.push(request.url())
  })
  mock = await setupTauriMock(page)
  for (const [file, content] of Object.entries(buildResearchVaultFiles().files)) mock.writeVaultFile(file, content)
})

test.afterEach(() => {
  mock?.dispose()
  expect(pageErrors, `Uncaught page errors: ${pageErrors.join('; ')}`).toEqual([])
  expect(missingMessages).toEqual([])
  expect(openUiRequests).toEqual([])
})

async function setFlag(page: Page, on: boolean) {
  await page.getByRole('button', { name: '設定', exact: true }).click()
  const settings = page.getByRole('dialog', { name: '設定', exact: true })
  await settings.getByRole('tab', { name: '常規設定' }).click()
  const flag = settings.getByRole('switch', { name: FLAG })
  await expect(flag).toBeChecked({ checked: !on })
  await flag.click()
  await expect(flag).toBeChecked({ checked: on })
  await expect.poll(() => mock.getStoreKey('almanacUiSlotsV1')).toBe(on)
  await page.keyboard.press('Escape')
  await expect(settings).toHaveCount(0)
}

function overview(page: Page) {
  return page.getByRole('region', { name: '總覽' })
}

async function openOverview(page: Page) {
  await page.getByRole('navigation', { name: '主要導覽' }).getByRole('button', { name: '總覽', exact: true }).click()
  await expect(overview(page).getByRole('region', { name: '狀態' })).toBeVisible()
}

async function openHealthDomain(page: Page) {
  // 導覽改版（ALMNC-119.1）後整理不在主導覽，暫時從 ⌘K「開啟整理」進入
  await openOrganize(page)
  await page.getByRole('tab', { name: '領域' }).click()
  const domain = page.getByRole('article', { name: '健康' })
  if (!await domain.isVisible()) await page.getByRole('button', { name: /^健康/ }).first().click()
  await expect(domain).toBeVisible()
  await expect(domain.getByRole('heading', { name: /^章節/ })).toBeVisible()
  return domain
}

test('開旗標出現預設內容；壞檔只讓該區塊顯示錯誤並可回到預設；關旗標後插槽消失', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await page.goto('/core/main')
  await waitForMainBoot(page)

  // 預設關閉：總覽與領域頁都沒有插槽
  await openOverview(page)
  await expect(overview(page).getByRole('region', { name: OVERVIEW_SLOT })).toHaveCount(0)
  let domain = await openHealthDomain(page)
  await expect(domain.getByRole('region', { name: DOMAIN_SLOT })).toHaveCount(0)

  // 開旗標：領域頁與總覽出現預設內容
  await setFlag(page, true)
  await expect(domain.getByRole('region', { name: DOMAIN_SLOT })).toContainText(DOMAIN_DEFAULT)
  await openOverview(page)
  const overviewSlot = overview(page).getByRole('region', { name: OVERVIEW_SLOT })
  await expect(overviewSlot).toContainText(OVERVIEW_DEFAULT)
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(scheme === 'dark')
    await overviewSlot.screenshot({ path: testInfo.outputPath(`ui-slot-overview-${scheme}.png`), animations: 'disabled' })
  }
  await page.emulateMedia({ colorScheme: 'light' })

  // 總覽寫入自訂內容、領域總覽寫入壞的 .openui，重開 App 讀檔
  mock.writeVaultFile('.notegen/slots/overview-below-status.openui', encode('root = Page([Paragraph("Scott 的總覽"), LinkList("常用", [Link("健康", "20 領域/健康.md")])])'))
  mock.writeVaultFile('.notegen/slots/domain-overview.openui', encode('root = Page([Unknown("壞掉")])'))
  await page.reload()
  await waitForMainBoot(page)
  await openOverview(page)
  await expect(overviewSlot.getByText('Scott 的總覽')).toBeVisible()
  await expect(overviewSlot.getByRole('link', { name: '健康' })).toBeVisible()
  await expect(overviewSlot.getByRole('alert')).toHaveCount(0)

  domain = await openHealthDomain(page)
  const domainSlot = domain.getByRole('region', { name: DOMAIN_SLOT })
  const alert = domainSlot.getByRole('alert')
  await expect(alert).toContainText('這個區塊無法顯示')
  // 只有這一塊壞：領域頁其他區塊照常
  await expect(domain.getByRole('alert')).toHaveCount(1)
  await expect(domain.getByRole('heading', { name: /^章節/ })).toBeVisible()
  await expect(domain.getByRole('heading', { name: '定位問題' })).toBeVisible()

  // 回到預設：檔案改名成 .bak，顯示預設內容
  await alert.getByRole('button', { name: '回到預設' }).click()
  await expect(domainSlot).toContainText(DOMAIN_DEFAULT)
  await expect(domainSlot.getByRole('alert')).toHaveCount(0)
  expect(mock.readVaultFile('.notegen/slots/domain-overview.openui.bak')).toContain('Unknown')

  // 關旗標：插槽消失
  await setFlag(page, false)
  await expect(domain.getByRole('region', { name: DOMAIN_SLOT })).toHaveCount(0)
  await openOverview(page)
  await expect(overview(page).getByRole('region', { name: OVERVIEW_SLOT })).toHaveCount(0)
})
