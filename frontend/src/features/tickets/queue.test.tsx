import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cable } from '@/lib/cable'
import type { OrgMessage, Role, SavedView, Ticket } from '@/lib/types'
import { directoryFor, directoryUser, meFor, ticketFor } from '@/test/fixtures'
import { gate } from '@/test/gate'
import { renderApp } from '@/test/render'
import { server } from '@/test/server'

vi.mock('@/lib/cable', () => ({
  resetCable: vi.fn(),
  cable: {
    subscribe: vi.fn(() => () => {}),
    join: vi.fn(() => ({ perform: vi.fn(), unsubscribe: vi.fn() })),
  },
}))

const TICKETS = [ticketFor(1001), ticketFor(1002), ticketFor(1003)]
let listRequests: URLSearchParams[] = []

function setup({
  role = 'agent' as Role,
  tickets = TICKETS,
  views = [] as SavedView[],
  path = '/app/tickets',
} = {}) {
  server.use(
    http.get('*/api/v1/me', () => HttpResponse.json(meFor(role))),
    http.get('*/api/v1/saved_views', () => HttpResponse.json({ saved_views: views })),
    http.get('*/api/v1/directory/users', ({ request }) => {
      const wanted = new URL(request.url).searchParams.get('role')
      const maria = directoryUser(4, 'Maria Lopez', { role: 'customer' })
      return HttpResponse.json(directoryFor(wanted === 'customer' ? [maria] : []))
    }),
    http.get('*/api/v1/tickets', ({ request }) => {
      const params = new URL(request.url).searchParams
      if (params.get('per_page') !== '1') listRequests.push(params)
      return HttpResponse.json({
        tickets,
        meta: { page: 1, pages: 1, count: tickets.length },
      })
    }),
  )
  return renderApp(path)
}

const row = (number: number) => screen.findByRole('row', { name: new RegExp(`#${number}`) })
const lastRequest = () => listRequests[listRequests.length - 1]

function push(type: OrgMessage['type'], ticket: Ticket) {
  const calls = vi.mocked(cable.subscribe).mock.calls
  const handler = calls[calls.length - 1][2] as (message: OrgMessage) => void
  act(() => handler({ type, ticket }))
}

beforeEach(() => {
  listRequests = []
  vi.mocked(cable.subscribe).mockClear()
})

describe('ticket queue', () => {
  it('lists tickets with their number, subject and requester', async () => {
    setup()

    const first = await row(1001)
    expect(within(first).getByRole('link', { name: 'Ticket subject 1001' })).toHaveAttribute(
      'href',
      '/app/tickets/1001',
    )
    expect(within(first).getByText('Maria Lopez')).toBeInTheDocument()
  })

  it('writes a status filter to the URL and the query', async () => {
    const { router } = setup()
    await row(1001)

    await userEvent.click(screen.getByRole('button', { name: 'Status' }))
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Open' }))

    expect(router.state.location.search).toBe('?status=open')
    await waitFor(() => expect(lastRequest().get('status')).toBe('open'))
  })

  it('applies a saved view from the sidebar, with its count', async () => {
    const view: SavedView = {
      id: 12,
      name: 'Urgent',
      filters: { priority: ['urgent'] },
      shared: true,
      position: 0,
      icon: null,
      user_id: null,
    }
    const { router } = setup({ views: [view] })

    const link = await screen.findByRole('link', { name: /Urgent/ })
    await waitFor(() => expect(link).toHaveTextContent('3'))
    await userEvent.click(link)

    expect(router.state.location.search).toBe('?view=12')
    await waitFor(() => expect(lastRequest().get('priority')).toBe('urgent'))
  })

  it.each([
    [{ updated: 3, failed: [] }, 'Updated 3 tickets'],
    [{ updated: 2, failed: [{ number: 1003, error: 'forbidden' }] }, 'Updated 2, 1 failed'],
  ])('assigns the selection to me and reports %o', async (result, message) => {
    let body: unknown
    server.use(
      http.post('*/api/v1/tickets/bulk', async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(result)
      }),
    )
    setup()
    await row(1001)

    await userEvent.click(screen.getByRole('checkbox', { name: 'Select all tickets' }))
    const bar = screen.getByRole('toolbar', { name: 'Bulk actions' })
    await userEvent.click(within(bar).getByRole('button', { name: 'Assign to me' }))

    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(body).toEqual({ numbers: [1001, 1002, 1003], changes: { assignee_id: 3 } })
  })

  it('moves with j and opens with Enter', async () => {
    const { router } = setup()
    await row(1001)

    await userEvent.keyboard('j')
    await userEvent.keyboard('{Enter}')

    expect(router.state.location.pathname).toBe('/app/tickets/1002')
  })

  it('selects with x and assigns with a', async () => {
    let body: unknown
    server.use(
      http.post('*/api/v1/tickets/bulk', async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ updated: 1, failed: [] })
      }),
    )
    setup()
    await row(1001)

    await userEvent.keyboard('jx')
    expect(screen.getByRole('checkbox', { name: 'Select ticket #1002' })).toBeChecked()
    await userEvent.keyboard('a')

    expect(await screen.findByText('Updated 1 ticket')).toBeInTheDocument()
    expect(body).toEqual({ numbers: [1002], changes: { assignee_id: 3 } })
  })

  it('focuses search with / and shows help with ?', async () => {
    setup()
    await row(1001)

    await userEvent.keyboard('/')
    const search = screen.getByRole('searchbox', { name: 'Search tickets' })
    expect(search).toHaveFocus()
    expect(search).toHaveValue('')
    await userEvent.tab()
    await userEvent.keyboard('?')

    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument()
  })

  it('offers to clear filters when a view is empty', async () => {
    const { router } = setup({ tickets: [], path: '/app/tickets?status=solved' })

    await userEvent.click(await screen.findByRole('button', { name: 'Clear filters' }))

    expect(router.state.location.search).toBe('')
  })

  it('shows an error with a retry', async () => {
    setup()
    server.use(
      http.get('*/api/v1/tickets', () => HttpResponse.json({ error: 'boom' }, { status: 500 })),
    )

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('patches updated tickets in place and holds new ones behind a pill', async () => {
    setup()
    await row(1001)
    expect(cable.subscribe).toHaveBeenCalledWith(
      'OrgChannel',
      {},
      expect.any(Function),
      expect.any(Function),
    )

    push('ticket.updated', ticketFor(1002, { subject: 'Edited live' }))
    expect(await screen.findByRole('link', { name: 'Edited live' })).toBeInTheDocument()

    push('ticket.created', ticketFor(1004))
    push('ticket.created', ticketFor(1005))
    expect(screen.getByRole('button', { name: '2 new tickets' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Ticket subject 1004' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: '2 new tickets' }))
    expect(screen.queryByRole('button', { name: '2 new tickets' })).not.toBeInTheDocument()
  })

  it('creates a ticket for a known requester with c', async () => {
    let body: unknown
    server.use(
      http.post('*/api/v1/tickets', async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ ticket: ticketFor(1009) }, { status: 201 })
      }),
    )
    const { router } = setup()
    await row(1001)

    await userEvent.keyboard('c')
    const dialog = screen.getByRole('dialog', { name: 'New ticket' })
    await userEvent.selectOptions(
      await within(dialog).findByRole('combobox', { name: 'Requester' }),
      await within(dialog).findByRole('option', { name: /Maria Lopez/ }),
    )
    await userEvent.type(within(dialog).getByLabelText('Subject'), 'Printer on fire')
    await userEvent.type(within(dialog).getByLabelText('Description'), 'Help')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create ticket' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/tickets/1009'))
    expect(body).toMatchObject({ requester_id: 4, subject: 'Printer on fire', description: 'Help' })
  })

  it('saves the current filters as a view; only leads may share it', async () => {
    let body: unknown
    server.use(
      http.post('*/api/v1/saved_views', async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ saved_view: { id: 5 } }, { status: 201 })
      }),
    )
    setup({ path: '/app/tickets?status=open,pending' })
    await row(1001)

    await userEvent.click(screen.getByRole('button', { name: 'Save view' }))
    const dialog = screen.getByRole('dialog', { name: 'Save view' })
    expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument()
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Mine')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(body).toEqual({
        name: 'Mine',
        shared: false,
        filters: { status: ['open', 'pending'] },
      }),
    )
  })

  const theirs = { id: 2, name: 'Priya Shah', avatar_color: null }

  it('applies a bulk action only when a menu item is chosen', async () => {
    const posts: unknown[] = []
    server.use(
      http.post('*/api/v1/tickets/bulk', async ({ request }) => {
        posts.push(await request.json())
        return HttpResponse.json({ updated: 1, failed: [] })
      }),
    )
    setup()
    await row(1001)
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select ticket #1001' }))

    screen.getByRole('button', { name: 'Set status' }).focus()
    await userEvent.keyboard('solved')
    expect(posts).toEqual([])
    await userEvent.keyboard('{Enter}')
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Solved' }))

    await waitFor(() =>
      expect(posts).toEqual([{ numbers: [1001], changes: { status: 'solved' } }]),
    )
  })

  it.each([
    ['agent', true],
    ['lead', false],
  ] as const)('for %s, disables actions on other people tickets: %s', async (role, disabled) => {
    setup({ role, tickets: [ticketFor(1001, { assignee: theirs }), ticketFor(1002)] })
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select ticket #1001' }))
    const bar = screen.getByRole('toolbar', { name: 'Bulk actions' })

    for (const name of ['Assign to me', 'Assign', 'Set status', 'Set priority', 'Set team']) {
      const button = within(bar).getByRole('button', { name })
      if (disabled) expect(button).toBeDisabled()
      else expect(button).toBeEnabled()
    }

    // A mixed selection keeps the actions.
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select ticket #1002' }))
    expect(within(bar).getByRole('button', { name: 'Set status' })).toBeEnabled()
  })

  it('keeps typed tags when the change fails', async () => {
    server.use(
      http.post('*/api/v1/tickets/bulk', () =>
        HttpResponse.json({ updated: 0, failed: [{ number: 1001, error: 'nope' }] }),
      ),
    )
    setup()
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select ticket #1001' }))

    await userEvent.type(screen.getByRole('textbox', { name: 'Tags' }), 'vip{Enter}')

    expect(await screen.findByText('Updated 0, 1 failed')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Tags' })).toHaveValue('vip')
  })

  it('says a missing view is missing instead of listing everything', async () => {
    const { router } = setup({ path: '/app/tickets?view=99' })

    expect(await screen.findByRole('heading', { name: 'View not found' })).toBeInTheDocument()
    expect(screen.getByText('No saved views yet.')).toBeInTheDocument()
    expect(screen.queryByRole('row', { name: /#1001/ })).not.toBeInTheDocument()
    expect(listRequests).toEqual([])

    await userEvent.click(screen.getByRole('button', { name: 'Show all tickets' }))
    expect(router.state.location.search).toBe('')
    expect(await row(1001)).toBeInTheDocument()
  })

  it('shows saved views loading, then an error with a retry', async () => {
    const views = gate()
    setup({ path: '/app/tickets?view=99' })
    server.use(
      http.get('*/api/v1/saved_views', async () => {
        await views.opened
        return HttpResponse.json({ error: 'boom' }, { status: 500 })
      }),
    )

    expect(await screen.findByRole('status', { name: 'Loading saved views' })).toBeInTheDocument()
    views.open()
    expect(await screen.findByText('Saved views did not load.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'This view could not be loaded' })).toBeInTheDocument()
  })

  it('drops a pending search when the filters are cleared', async () => {
    const { router } = setup({ path: '/app/tickets?status=open' })
    await row(1001)

    await userEvent.type(screen.getByRole('searchbox'), 'printer')
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }))
    await new Promise((resolve) => setTimeout(resolve, 400))

    expect(router.state.location.search).toBe('')
    expect(screen.getByRole('searchbox')).toHaveValue('')
  })

  it('searches after a pause', async () => {
    const { router } = setup()
    await row(1001)

    await userEvent.type(screen.getByRole('searchbox'), 'printer')

    await waitFor(() => expect(router.state.location.search).toBe('?q=printer'))
    expect(screen.getByRole('searchbox')).toHaveValue('printer')
  })

  it('moves a page past the end back to the last page', async () => {
    const { router } = setup({ path: '/app/tickets?page=4' })

    await waitFor(() => expect(router.state.location.search).toBe('?page=1'))
  })

  it('moves focus to the heading when a pager button disables itself', async () => {
    setup()
    server.use(
      http.get('*/api/v1/tickets', ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get('page') ?? 1)
        return HttpResponse.json({ tickets: TICKETS, meta: { page, pages: 2, count: 30 } })
      }),
    )
    const user = userEvent.setup()
    await screen.findByText(/page 1 of 2/)
    const heading = screen.getByRole('heading', { name: 'Tickets' })

    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(heading).toHaveFocus()

    await screen.findByText(/page 2 of 2/)
    await user.click(screen.getByRole('button', { name: 'Previous' }))
    expect(heading).toHaveFocus()
  })

  it('refetches the list when the socket reconnects', async () => {
    setup()
    await row(1001)
    const before = listRequests.length
    const calls = vi.mocked(cable.subscribe).mock.calls

    act(() => calls[calls.length - 1][3]?.())

    await waitFor(() => expect(listRequests.length).toBeGreaterThan(before))
  })

  it('recounts views at most once per window of live messages', async () => {
    let counts = 0
    setup()
    server.use(
      http.get('*/api/v1/tickets', ({ request }) => {
        if (new URL(request.url).searchParams.get('per_page') === '1') counts += 1
        return HttpResponse.json({ tickets: TICKETS, meta: { page: 1, pages: 1, count: 3 } })
      }),
    )
    await row(1001)
    await waitFor(() => expect(counts).toBe(1))

    for (let index = 0; index < 5; index += 1) push('ticket.updated', ticketFor(1001))

    await waitFor(() => expect(counts).toBe(2))
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(counts).toBe(2)
  })

  it('keeps the search when Back returns to it', async () => {
    const view: SavedView = {
      id: 12,
      name: 'Urgent',
      filters: { priority: ['urgent'] },
      shared: true,
      position: 0,
      icon: null,
      user_id: null,
    }
    const { router } = setup({ views: [view], path: '/app/tickets?status=open' })
    await row(1001)
    const search = () => screen.getByRole('searchbox')
    await userEvent.type(search(), 'printer')
    await waitFor(() => expect(router.state.location.search).toBe('?status=open&q=printer'))
    await userEvent.click(screen.getByRole('link', { name: /Urgent/ }))
    expect(search()).toHaveValue('')

    await act(() => router.navigate(-1))
    await new Promise((resolve) => setTimeout(resolve, 400))

    expect(router.state.location.search).toBe('?status=open&q=printer')
    expect(search()).toHaveValue('printer')
  })

  it('leaves shortcuts alone while a bulk menu button has focus', async () => {
    const posts: unknown[] = []
    server.use(
      http.post('*/api/v1/tickets/bulk', async ({ request }) => {
        posts.push(await request.json())
        return HttpResponse.json({ updated: 1, failed: [] })
      }),
    )
    setup()
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select ticket #1001' }))

    screen.getByRole('button', { name: 'Set status' }).focus()
    await userEvent.keyboard('a')
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(posts).toEqual([])
  })

  it('treats a malformed view id as a missing view', async () => {
    setup({ path: '/app/tickets?view=abc' })

    expect(await screen.findByRole('heading', { name: 'View not found' })).toBeInTheDocument()
    expect(listRequests).toEqual([])
  })
})
