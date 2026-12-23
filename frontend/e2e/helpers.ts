import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test'

export type Role = 'admin' | 'lead' | 'agent' | 'customer'

/**
 * A browser context that looks like a new visitor. Demo sandboxes are rate
 * limited per client IP; Rails takes it from X-Forwarded-For when the request
 * comes from a local address, so each visitor gets a documentation address.
 */
export function newVisitor(browser: Browser): Promise<BrowserContext> {
  const octet = () => 1 + Math.floor(Math.random() * 254)
  return browser.newContext({
    extraHTTPHeaders: { 'X-Forwarded-For': `203.${octet()}.${octet()}.${octet()}` },
  })
}

/** Clicks a seat on the demo landing page and waits for that persona's home. */
export async function enterDemo(page: Page, role: Role) {
  await page.goto('/demo')
  await page.getByRole('button', { name: `Enter as ${role}` }).click()
  await expect(page).toHaveURL(role === 'customer' ? /\/o\/[^/]+$/ : /\/app\/tickets/)
}

/** The slug of the sandbox the page is signed in to. */
export async function sandboxSlug(page: Page): Promise<string> {
  const response = await page.request.get('/api/v1/me')
  return (await response.json()).organization.slug
}

export const queueRows = (page: Page) =>
  page.getByRole('row').filter({ has: page.getByRole('cell') })
