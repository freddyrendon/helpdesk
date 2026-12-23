import { expect, test } from '@playwright/test'
import { enterDemo, newVisitor } from './helpers'

test('a customer is offered an article, then submits a request', async ({ browser }) => {
  const page = await (await newVisitor(browser)).newPage()
  await enterDemo(page, 'customer')

  await page.getByRole('link', { name: 'Submit a request', exact: true }).first().click()
  const subject = 'How do I reset my password?'
  await page.getByRole('textbox', { name: 'Subject' }).fill(subject)

  await expect(page.getByText('These articles might help')).toBeVisible()
  await expect(page.getByRole('link', { name: /password/i }).first()).toBeVisible()

  await page.getByRole('textbox', { name: 'Description' }).fill('The reset email never arrives.')
  await page.getByRole('button', { name: 'Submit request' }).click()

  await expect(page).toHaveURL(/\/o\/[^/]+\/tickets\/\d+$/)
  await expect(page.getByRole('heading', { level: 1, name: subject })).toBeVisible()
  await expect(page.getByText('The reset email never arrives.')).toBeVisible()
})
