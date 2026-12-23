import { expect, test } from '@playwright/test'
import { enterDemo, newVisitor, sandboxSlug } from './helpers'

test("an agent sees a customer's reply without reloading", async ({ browser }) => {
  const agent = await (await newVisitor(browser)).newPage()
  await enterDemo(agent, 'agent')
  const slug = await sandboxSlug(agent)

  // Switching persona would end the agent's session, so the second person is a
  // new customer of the same sandbox, signed up through its portal's API.
  const visitor = await newVisitor(browser)
  const config = await visitor.request.get('/api/v1/config')
  expect(config.ok()).toBe(true)
  const token = (await visitor.cookies()).find((cookie) => cookie.name === 'CSRF-TOKEN')!.value
  const registration = await visitor.request.post(`/api/v1/portal/${slug}/registrations`, {
    headers: { 'X-CSRF-Token': decodeURIComponent(token) },
    data: { name: 'Robin Vale', email: `robin.${Date.now()}@example.com`, password: 'password123' },
  })
  expect(registration.status()).toBe(201)

  const customer = await visitor.newPage()
  await customer.goto(`/o/${slug}/tickets/new`)
  await customer.getByRole('textbox', { name: 'Subject' }).fill('Exports are stuck')
  await customer.getByRole('textbox', { name: 'Description' }).fill('Nothing has arrived today.')
  await customer.getByRole('button', { name: 'Submit request' }).click()
  await expect(customer).toHaveURL(/\/tickets\/\d+$/)
  const number = customer.url().split('/').pop()!

  // The presence channel tells us the agent's page is subscribed before the reply is sent.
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
