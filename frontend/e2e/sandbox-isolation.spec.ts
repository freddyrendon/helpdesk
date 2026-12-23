import { expect, test } from '@playwright/test'
import { enterDemo, newVisitor, sandboxSlug } from './helpers'

test('renaming one sandbox leaves another alone', async ({ browser }) => {
  const first = await (await newVisitor(browser)).newPage()
  const second = await (await newVisitor(browser)).newPage()
  await enterDemo(first, 'admin')
  await enterDemo(second, 'admin')
  expect(await sandboxSlug(first)).not.toBe(await sandboxSlug(second))

  await first.goto('/app/admin/organization')
  const name = first.getByRole('textbox', { name: 'Name' })
  await name.fill('Initech Support')
  await first.getByRole('button', { name: 'Save changes' }).click()
  await expect(first.getByText('Organization saved')).toBeVisible()
  await first.reload()
  await expect(name).toHaveValue('Initech Support')

  await second.goto('/app/admin/organization')
  await expect(second.getByRole('textbox', { name: 'Name' })).toHaveValue('Acme Cloud')
})
