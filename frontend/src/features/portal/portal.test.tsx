import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cable } from '@/lib/cable'
import { meFor } from '@/test/fixtures'
import { article, articleSummary, portalMessage, portalTicket } from '@/test/portal'
import { renderApp } from '@/test/render'
import { server } from '@/test/server'

vi.mock('@/lib/cable', () => ({
  resetCable: vi.fn(),
  cable: {
    subscribe: vi.fn(() => () => {}),
    join: vi.fn(() => ({ perform: vi.fn(), unsubscribe: vi.fn() })),
  },
}))

const ORG = '/o/acme-cloud'
const API = '*/api/v1/portal/acme-cloud'

const asCustomer = () =>
  server.use(http.get('*/api/v1/me', () => HttpResponse.json(meFor('customer'))))

const ticketIs = (ticket = portalTicket(), messages = [portalMessage(1, 'Try **resetting** it.')]) =>
  server.use(http.get(`${API}/tickets/1001`, () => HttpResponse.json({ ticket, messages })))

const file = (name: string, size = 10) => {
  const made = new File(['x'], name, { type: 'text/plain' })
  Object.defineProperty(made, 'size', { value: size })
  return made
}

afterEach(() => vi.mocked(cable.subscribe).mockClear())

describe('portal home', () => {
  it('shows search, category cards and the two request actions in the brand color', async () => {
    renderApp(ORG)

    expect(await screen.findByRole('link', { name: /Getting started/ })).toHaveAttribute(
      'href',
      `${ORG}/kb?category=getting-started`,
    )
    expect(screen.getByRole('searchbox', { name: 'Search the help center' })).toBeInTheDocument()
    const main = screen.getByRole('main')
    expect(within(main).getByRole('link', { name: /Submit a request/ })).toBeInTheDocument()
    expect(within(main).getByRole('link', { name: /My requests/ })).toHaveAttribute(
      'href',
      `${ORG}/tickets`,
    )
    expect(document.querySelector<HTMLElement>('.portal-brand')?.style.getPropertyValue('--brand')).toBe(
      '#0f766e',
    )
  })

  it('searches the help center', async () => {
    const { router } = renderApp(ORG)

    await userEvent.type(await screen.findByRole('searchbox'), 'password{Enter}')

    await waitFor(() => expect(router.state.location.pathname).toBe(`${ORG}/kb`))
    expect(router.state.location.search).toBe('?q=password')
  })

  it('says when there is no such help center', async () => {
    server.use(http.get('*/api/v1/portal/nope', () => HttpResponse.json({ error: 'not_found' }, { status: 404 })))
    renderApp('/o/nope')

    expect(await screen.findByRole('heading', { name: 'Help center not found' })).toBeInTheDocument()
  })
})

describe('public knowledge base', () => {
  it('lists articles, and filters them by the q param', async () => {
    const queries: (string | null)[] = []
    server.use(
      http.get(`${API}/kb`, ({ request }) => {
        const q = new URL(request.url).searchParams.get('q')
        queries.push(q)
        return HttpResponse.json({ articles: q ? [] : [articleSummary] })
      }),
    )
    renderApp(`${ORG}/kb`)
    expect(await screen.findByRole('link', { name: articleSummary.title })).toBeInTheDocument()

    await userEvent.type(screen.getByRole('searchbox'), 'zebra{Enter}')

    expect(await screen.findByText('No articles found')).toBeInTheDocument()
    expect(queries).toContain('zebra')
  })

  it('shows excerpts without Markdown syntax', async () => {
    const excerpt = '## Steps\n\n1. Click **Forgot** on the [sign in page](https://x.test/a) with `user_id`...'
    server.use(
      http.get(`${API}/kb`, () =>
        HttpResponse.json({ articles: [{ ...articleSummary, excerpt }] }),
      ),
    )
    renderApp(`${ORG}/kb`)

    expect(
      await screen.findByText('Steps Click Forgot on the sign in page with user_id...'),
    ).toBeInTheDocument()
  })

  it('renders an article as Markdown without raw HTML or script links', async () => {
    renderApp(`${ORG}/kb/reset-password`)

    expect(await screen.findByRole('heading', { level: 1, name: article.title })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Steps' })).toBeInTheDocument()
    expect(document.querySelector('img')).not.toBeInTheDocument()
    expect(screen.getByText('bad').closest('a')?.getAttribute('href') ?? '').not.toContain('javascript')
  })

  it('records a helpful vote', async () => {
    const bodies: unknown[] = []
    server.use(
      http.post(`${API}/kb/reset-password/vote`, async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json({ helpful: true, helpful_count: 4, not_helpful_count: 1 })
      }),
    )
    renderApp(`${ORG}/kb/reset-password`)

    await userEvent.click(await screen.findByRole('button', { name: 'Yes' }))

    expect(await screen.findByText(/thanks for the feedback/i)).toBeInTheDocument()
    expect(bodies).toEqual([{ helpful: true }])
  })
})

describe('new request', () => {
  it('suggests articles for the subject, from three characters on', async () => {
    asCustomer()
    const queries: string[] = []
    server.use(
      http.get(`${API}/kb/suggest`, ({ request }) => {
        queries.push(new URL(request.url).searchParams.get('q')!)
        return HttpResponse.json({ articles: [{ title: articleSummary.title, slug: 'reset-password' }] })
      }),
    )
    renderApp(`${ORG}/tickets/new`)

    await userEvent.type(await screen.findByLabelText('Subject'), 'reset password')

    expect(await screen.findByText('These articles might help')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: articleSummary.title })).toHaveAttribute(
      'href',
      `${ORG}/kb/reset-password`,
    )
    // Debounced: one request for the whole phrase, not one per keystroke.
    expect(queries).toEqual(['reset password'])
  })

  it('does not let a customer choose urgent', async () => {
    asCustomer()
    renderApp(`${ORG}/tickets/new`)

    const priority = await screen.findByLabelText('Priority')

    const options = within(priority).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['Low', 'Normal', 'High'])
  })

  it('requires a subject and a description', async () => {
    asCustomer()
    renderApp(`${ORG}/tickets/new`)

    await userEvent.click(await screen.findByRole('button', { name: 'Submit request' }))

    expect(await screen.findByText('Enter a subject')).toBeInTheDocument()
    expect(screen.getByText('Enter a description')).toBeInTheDocument()
  })

  it.each([
    ['a file over 5 MB', [file('big.txt', 5 * 1024 * 1024 + 1)], 'Attachments must be 5 MB or smaller'],
    ['a sixth file', [1, 2, 3, 4, 5, 6].map((n) => file(`${n}.txt`)), 'At most 5 attachments'],
  ])('refuses %s', async (_name, files, message) => {
    asCustomer()
    renderApp(`${ORG}/tickets/new`)

    await userEvent.upload(await screen.findByLabelText('Attachments'), files)

    expect(screen.getByRole('alert')).toHaveTextContent(message)
  })

  it('creates the request, then sends the files as the first reply', async () => {
    asCustomer()
    const calls: unknown[] = []
    server.use(
      http.post(`${API}/tickets`, async ({ request }) => {
        calls.push(await request.json())
        return HttpResponse.json({ ticket: portalTicket() }, { status: 201 })
      }),
      http.post(`${API}/tickets/1001/messages`, async ({ request }) => {
        // jsdom's File does not survive Node's fetch, so count the parts.
        const raw = await request.text()
        calls.push([
          /name="body"\r\n\r\n(.*)\r\n/.exec(raw)?.[1],
          raw.match(/name="attachments\[\]"/g)?.length,
        ])
        return HttpResponse.json({ message: portalMessage(1, 'Attachments', false) }, { status: 201 })
      }),
    )
    const { router } = renderApp(`${ORG}/tickets/new`)

    await userEvent.type(await screen.findByLabelText('Subject'), 'Cannot sign in')
    await userEvent.type(screen.getByLabelText('Description'), 'Nothing happens')
    await screen.findByRole('option', { name: 'Billing' })
    await userEvent.selectOptions(screen.getByLabelText('Category'), '7')
    await userEvent.upload(screen.getByLabelText('Attachments'), [file('a.txt'), file('b.txt')])
    await userEvent.click(screen.getByRole('button', { name: 'Submit request' }))

    await waitFor(() => expect(router.state.location.pathname).toBe(`${ORG}/tickets/1001`))
    expect(calls).toEqual([
      { subject: 'Cannot sign in', description: 'Nothing happens', priority: 'normal', category_id: 7 },
      ['Attachments', 2],
    ])
  })
})

describe('new request problems', () => {
  it('keeps the request and says so when the files cannot be uploaded', async () => {
    asCustomer()
    server.use(
      http.post(`${API}/tickets`, () =>
        HttpResponse.json({ ticket: portalTicket() }, { status: 201 }),
      ),
      http.post(`${API}/tickets/1001/messages`, () =>
        HttpResponse.json({ errors: ['File type not allowed'] }, { status: 422 }),
      ),
    )
    const { router } = renderApp(`${ORG}/tickets/new`)

    await userEvent.type(await screen.findByLabelText('Subject'), 'Cannot sign in')
    await userEvent.type(screen.getByLabelText('Description'), 'Nothing happens')
    await userEvent.upload(screen.getByLabelText('Attachments'), file('a.txt'))
    await userEvent.click(screen.getByRole('button', { name: 'Submit request' }))

    await waitFor(() => expect(router.state.location.pathname).toBe(`${ORG}/tickets/1001`))
    expect(
      await screen.findByText(/files were not uploaded: File type not allowed/),
    ).toBeInTheDocument()
  })

  it('says when categories are loading or could not be loaded, and retries', async () => {
    asCustomer()
    let fail = true
    server.use(
      http.get('*/api/v1/categories', () =>
        fail
          ? new HttpResponse(null, { status: 500 })
          : HttpResponse.json({ categories: [{ id: 7, name: 'Billing' }] }),
      ),
    )
    renderApp(`${ORG}/tickets/new`)

    expect(await screen.findByRole('option', { name: 'Loading categories…' })).toBeInTheDocument()
    expect(await screen.findByText('Categories could not be loaded.')).toBeInTheDocument()

    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('option', { name: 'Billing' })).toBeInTheDocument()
  })
})

describe('my requests', () => {
  it('lists them and filters by state', async () => {
    asCustomer()
    const statuses: (string | null)[] = []
    server.use(
      http.get(`${API}/tickets`, ({ request }) => {
        const status = new URL(request.url).searchParams.get('status')
        statuses.push(status)
        return HttpResponse.json({
          tickets: status ? [] : [portalTicket()],
          meta: { page: 1, pages: 1, count: status ? 0 : 1 },
        })
      }),
    )
    renderApp(`${ORG}/tickets`)
    expect(await screen.findByRole('link', { name: /Cannot sign in/ })).toHaveAttribute(
      'href',
      `${ORG}/tickets/1001`,
    )

    await userEvent.click(screen.getByRole('link', { name: 'Solved' }))

    expect(await screen.findByText('No requests here')).toBeInTheDocument()
    expect(statuses).toContain('solved,closed')
  })

  it('clears the search box when a tab drops the search', async () => {
    asCustomer()
    renderApp(`${ORG}/tickets?q=printer`)
    const box = await screen.findByRole('searchbox', { name: 'Search my requests' })
    expect(box).toHaveValue('printer')

    await userEvent.click(screen.getByRole('link', { name: 'Open' }))

    expect(screen.getByRole('searchbox', { name: 'Search my requests' })).toHaveValue('')
  })
})

describe('request page', () => {
  it('shows the thread and no rating form while open', async () => {
    asCustomer()
    ticketIs()
    renderApp(`${ORG}/tickets/1001`)

    expect(await screen.findByRole('heading', { level: 1, name: 'Cannot sign in' })).toBeInTheDocument()
    expect(screen.getByText('The sign in button does nothing.')).toBeInTheDocument()
    expect(screen.getByText('resetting')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: /rate/i })).not.toBeInTheDocument()
  })

  it('asks for a rating once solved, then says thanks', async () => {
    asCustomer()
    ticketIs(portalTicket({ status: 'solved' }))
    const bodies: unknown[] = []
    server.use(
      http.post(`${API}/tickets/1001/csat`, async ({ request }) => {
        bodies.push(await request.json())
        const ticket = portalTicket({ status: 'solved', csat_score: 4, csat_comment: 'Quick' })
        return HttpResponse.json({ ticket }, { status: 201 })
      }),
    )
    renderApp(`${ORG}/tickets/1001`)

    await userEvent.click(await screen.findByRole('radio', { name: '4 stars' }))
    await userEvent.type(screen.getByLabelText(/comment/i), 'Quick')
    await userEvent.click(screen.getByRole('button', { name: 'Send rating' }))

    expect(await screen.findByText('Thanks for your feedback')).toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(bodies).toEqual([{ score: 4, comment: 'Quick' }])
  })

  it('takes no replies once closed', async () => {
    asCustomer()
    ticketIs(portalTicket({ status: 'closed' }))
    renderApp(`${ORG}/tickets/1001`)

    expect(await screen.findByText(/this request is closed/i)).toBeInTheDocument()
    expect(screen.queryByLabelText('Your reply')).not.toBeInTheDocument()
  })

  const replyReturns = (body: string) =>
    server.use(
      http.post(`${API}/tickets/1001/messages`, () =>
        HttpResponse.json({ message: portalMessage(2, body, false) }, { status: 201 }),
      ),
    )

  const reply = async (body: string) => {
    const box = await screen.findByLabelText('Your reply')
    await userEvent.type(box, body)
    await userEvent.click(screen.getByRole('button', { name: 'Send reply' }))
    return box
  }

  it('adds the first reply to an empty thread from the POST response', async () => {
    asCustomer()
    ticketIs(portalTicket(), [])
    replyReturns('Still broken')
    renderApp(`${ORG}/tickets/1001`)

    const box = await reply('Still broken')

    await waitFor(() => expect(box).toHaveValue(''))
    const thread = screen.getByRole('list', { name: 'Conversation' })
    expect(within(thread).getByText('Still broken')).toBeInTheDocument()
    expect(within(thread).getAllByRole('listitem')).toHaveLength(2)
    expect(within(thread).getAllByText('Maria Lopez')).toHaveLength(2)
  })

  it('refetches after a reply that reopens the request', async () => {
    asCustomer()
    ticketIs(portalTicket({ status: 'pending' }), [])
    replyReturns('Here you go')
    renderApp(`${ORG}/tickets/1001`)
    await screen.findByText('Waiting on you')
    server.use(
      http.get(`${API}/tickets/1001`, () =>
        HttpResponse.json({
          ticket: portalTicket({ status: 'open' }),
          messages: [portalMessage(2, 'Here you go', false)],
        }),
      ),
    )

    await reply('Here you go')

    expect(await screen.findByText('Open')).toBeInTheDocument()
    expect(screen.getAllByText('Here you go')).toHaveLength(1)
  })

  it('shows why the server refused a reply, keeping the draft', async () => {
    asCustomer()
    ticketIs()
    server.use(
      http.post(`${API}/tickets/1001/messages`, () =>
        HttpResponse.json({ errors: ['File type not allowed'] }, { status: 422 }),
      ),
    )
    renderApp(`${ORG}/tickets/1001`)

    const box = await reply('See attached')

    expect(await screen.findByRole('alert')).toHaveTextContent('File type not allowed')
    expect(box).toHaveValue('See attached')
  })

  it('patches the page from TicketChannel', async () => {
    asCustomer()
    ticketIs()
    renderApp(`${ORG}/tickets/1001`)
    await screen.findByRole('heading', { level: 1, name: 'Cannot sign in' })
    const [channel, params, onMessage] = vi.mocked(cable.subscribe).mock.calls.at(-1)!
    expect([channel, params]).toEqual(['TicketChannel', { number: 1001 }])

    act(() =>
      onMessage({
        type: 'ticket.updated',
        ticket: portalTicket({ status: 'solved' }),
        messages: [portalMessage(9, 'All fixed now.')],
      }),
    )

    expect(await screen.findByText('All fixed now.')).toBeInTheDocument()
    expect(screen.getByText('Solved')).toBeInTheDocument()
  })

  it('says when the request does not exist', async () => {
    asCustomer()
    server.use(
      http.get(`${API}/tickets/5`, () => HttpResponse.json({ error: 'not_found' }, { status: 404 })),
    )
    renderApp(`${ORG}/tickets/5`)

    expect(await screen.findByRole('heading', { name: 'Request not found' })).toBeInTheDocument()
  })
})
