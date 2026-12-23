import { expect, test } from '@playwright/test'
import { enterDemo, newVisitor, queueRows } from './helpers'

test('an agent works the queue and leaves an internal note', async ({ browser }) => {
  const page = await (await newVisitor(browser)).newPage()
  await enterDemo(page, 'agent')

  await expect(page.getByRole('heading', { level: 1, name: 'Tickets' })).toBeVisible()
  await expect(queueRows(page).first()).toBeVisible()
  await queueRows(page).first().getByRole('link').click()
  await expect(page).toHaveURL(/\/app\/tickets\/\d+$/)

  const note = `Checked the logs, see the attached trace (${Date.now()})`
  await page.getByRole('tab', { name: 'Internal note' }).click()
  await page.getByRole('textbox', { name: 'Internal note' }).fill(note)
  await page.getByRole('button', { name: 'Add note' }).click()

  // The composer empties on success, so the text left on the page is the posted note.
  await expect(page.getByRole('textbox', { name: 'Internal note' })).toHaveValue('')
  await expect(page.getByText(note)).toBeVisible()
  await page.reload()
  await expect(page.getByText(note)).toBeVisible()
})
