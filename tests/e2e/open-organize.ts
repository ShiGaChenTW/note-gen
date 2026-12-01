import type { Page } from '@playwright/test'

export async function openOrganize(page: Page, command = '開啟整理') {
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox').fill(command)
  await page.getByRole('option', { name: command, exact: true }).click()
}
