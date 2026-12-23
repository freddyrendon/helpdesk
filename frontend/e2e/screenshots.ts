import { expect, test, type Page } from '@playwright/test'
import { enterDemo, newVisitor, queueRows, type Role } from './helpers'

// Regenerates the README's images: `pnpm screenshots`.
const shot = async (page: Page, name: string) => {
  await page.waitForLoadState('networkidle')
  await expect(page.locator('[data-slot="skeleton"]')).toHaveCount(0)
  await page.screenshot({ path: `../docs/screenshots/${name}.png`, animations: 'disabled' })
}

test.use({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' })

async function visit(browser: Parameters<typeof newVisitor>[0], role: Role) {
  const context = await newVisitor(browser)
  const page = await context.newPage()
  // The charts skip their entrance animation, so they are never caught half drawn.
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await enterDemo(page, role)
  return page
}

test('agent screens', async ({ browser }) => {
  const page = await visit(browser, 'agent')
  await expect(queueRows(page).first()).toBeVisible()
  await shot(page, 'queue-light')

  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await expect(page.locator('html')).toHaveClass(/dark/)
  await shot(page, 'queue-dark')
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })

  const found = await page.request.get('/api/v1/tickets?q=SSO%20login')
  const [ticket] = (await found.json()).tickets
  await page.goto(`/app/tickets/${ticket.number}`)
  await expect(page.getByRole('heading', { name: ticket.subject })).toBeVisible()
  await shot(page, 'ticket-detail')
})

test('dashboard', async ({ browser }) => {
  const page = await visit(browser, 'lead')
  await page.goto('/app/analytics')
  await expect(page.locator('.recharts-surface').first()).toBeVisible()
  await shot(page, 'dashboard')
})

test('customer portal', async ({ browser }) => {
  const page = await visit(browser, 'customer')
  await expect(page.getByRole('heading', { name: 'How can we help?' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Browse by topic' })).toBeVisible()
  await shot(page, 'portal')
})

test('admin console', async ({ browser }) => {
  const page = await visit(browser, 'admin')
  await page.goto('/app/admin/users')
  await expect(page.getByRole('cell', { name: /Dana Kim/ }).first()).toBeVisible()
  await shot(page, 'admin')
})
