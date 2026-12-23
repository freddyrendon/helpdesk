import { expect, test } from '@playwright/test'
import { enterDemo, newVisitor } from './helpers'

test('a lead can look at settings but not change them', async ({ browser }) => {
  const page = await (await newVisitor(browser)).newPage()
  await enterDemo(page, 'lead')

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Admin' }).click()

  await expect(page.getByRole('note', { name: 'Read only' })).toHaveText(
    'View only — admins can change settings',
  )
  await expect(page.getByRole('textbox', { name: 'Name' })).toBeDisabled()
})
