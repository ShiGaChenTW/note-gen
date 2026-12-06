import { expect, type Page } from '@playwright/test'

/**
 * 從 ⌘K「前往整理」進入整理工具。ALMNC-119.6 起整理是工作台的第三個分頁（審核｜資料源｜整理），
 * 指令名稱不變、導到工作台的整理分頁；分頁內容是名為「整理」的區塊，原本的 `getByRole('region', { name: '整理' })` 照用。
 */
export async function openOrganize(page: Page, command = '前往整理') {
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill(command)
  await page.getByRole('option', { name: command, exact: true }).click()
}

/**
 * 從主導覽「知識」頁打開某個領域的 MOC 頁（ALMNC-119.6 起整理分頁沒有「領域」，領域在知識頁）。
 * 知識頁會記得上次看的領域：已經停在該領域就不再點。其他語系傳 `nav`（主導覽的名稱、知識的名稱）。
 */
export async function openKnowledgeDomain(page: Page, name: string, nav = { label: '主要導覽', knowledge: '知識' }) {
  await page.getByRole('navigation', { name: nav.label }).getByRole('button', { name: new RegExp(`^${nav.knowledge}`) }).click()
  const knowledge = page.getByRole('region', { name: nav.knowledge, exact: true })
  const domain = knowledge.getByRole('article', { name })
  const row = knowledge.getByRole('button', { name: new RegExp(`^${name}`) }).first()
  await expect(domain.or(row).first()).toBeVisible({ timeout: 20_000 })
  if (!await domain.isVisible()) await row.click()
  await expect(domain).toBeVisible()
  return domain
}
