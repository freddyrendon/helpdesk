import { expect, test, type BrowserContext } from '@playwright/test'
import { newVisitor } from './helpers'

/** Signs the context up through the API, which leaves it signed in. */
async function register(context: BrowserContext, path: string, data: Record<string, string>) {
  await context.request.get('/api/v1/config')
  const token = (await context.cookies()).find((cookie) => cookie.name === 'CSRF-TOKEN')!.value
  const response = await context.request.post(`/api/v1${path}`, {
    headers: { 'X-CSRF-Token': decodeURIComponent(token) },
    data: { ...data, password: 'password123' },
  })
  expect(response.status()).toBe(201)
  return response.json()
}

test("staff see a customer's reply without reloading", async ({ browser }) => {
  // A demo visitor has one session, and only they may join their sandbox, so the
  // two people here are a new workspace's admin and a customer of its portal.
  const stamp = Date.now()
  const staff = await newVisitor(browser)
  const me = await register(staff, '/registrations', {
    organization_name: `Realtime ${stamp}`,
    name: 'Sam Staff',
    email: `sam.${stamp}@example.com`,
  })
  const slug = me.organization.slug
  const agent = await staff.newPage()

  const visitor = await newVisitor(browser)
  await register(visitor, `/portal/${slug}/registrations`, {
    name: 'Robin Vale',
    email: `robin.${stamp}@example.com`,
  })

  const customer = await visitor.newPage()
  await customer.goto(`/o/${slug}/tickets/new`)
  await customer.getByRole('textbox', { name: 'Subject' }).fill('Exports are stuck')
  await customer.getByRole('textbox', { name: 'Description' }).fill('Nothing has arrived today.')
  await customer.getByRole('button', { name: 'Submit request' }).click()
  await expect(customer).toHaveURL(/\/tickets\/\d+$/)
  const number = customer.url().split('/').pop()!

  // Send the reply only once TicketChannel has confirmed the agent's page is subscribed.
  const subscribed = new Promise<void>((resolve) => {
    agent.on('websocket', (socket) =>
      socket.on('framereceived', ({ payload }) => {
        const text = payload.toString()
        if (text.includes('confirm_subscription') && text.includes('TicketChannel')) resolve()
      }),
    )
  })
  await agent.goto(`/app/tickets/${number}`)
  await expect(agent.getByText('Nothing has arrived today.')).toBeVisible()
  await subscribed

  const reply = 'It is still stuck, any news?'
  await customer.getByRole('textbox', { name: 'Your reply' }).fill(reply)
  await customer.getByRole('button', { name: 'Send reply' }).click()

  await expect(agent.getByText(reply)).toBeVisible()
})
