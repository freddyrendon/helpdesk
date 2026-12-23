import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cable } from '@/lib/cable'
import type { Message, Role, TicketDetail, TicketStreamMessage } from '@/lib/types'
import {
  directoryFor,
  directoryUser,
  meFor,
  messageFor,
  ticketDetailFor,
} from '@/test/fixtures'
import { gate } from '@/test/gate'
import { renderApp } from '@/test/render'
import { server } from '@/test/server'

const perform = vi.fn()
const unsubscribe = vi.fn()

vi.mock('@/lib/cable', () => ({
  resetCable: vi.fn(),
  cable: { subscribe: vi.fn(() => () => {}), join: vi.fn() },
}))

interface Options {
  role?: Role
  ai?: boolean
  ticket?: TicketDetail
  messages?: Message[]
  path?: string
}

let posted: Record<string, unknown>[] = []

function setup({
  role = 'agent',
  ai = false,
  ticket = ticketDetailFor(1001),
  messages = [],
  path = '/app/tickets/1001',
}: Options = {}) {
  const sent = [...messages]
  server.use(
    http.get('*/api/v1/me', () => HttpResponse.json(meFor(role))),
    http.get('*/api/v1/config', () => HttpResponse.json({ ai_enabled: ai, demo_enabled: true })),
    http.get('*/api/v1/tickets/1001', () => HttpResponse.json({ ticket })),
    http.get('*/api/v1/tickets/1001/messages', () => HttpResponse.json({ messages: sent })),
    http.get('*/api/v1/tickets/1001/events', () =>
      HttpResponse.json({
        events: [
          {
            id: 1,
            action: 'priority_changed',
            data: { from: 'low', to: 'high' },
            created_at: '2026-12-20T13:00:00Z',
            actor: { id: 3, name: 'Dana Kim', avatar_color: null },
          },
        ],
      }),
    ),
    http.get('*/api/v1/canned_responses', () =>
      HttpResponse.json({
        canned_responses: [
          { id: 5, title: 'Greeting', body: 'Hi {{requester.first_name}}', shared: true, user_id: null },
        ],
      }),
    ),
    http.post('*/api/v1/tickets/1001/messages', async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      posted.push(body)
      const message = messageFor(100 + posted.length, String(body.body), {
        internal: Boolean(body.internal),
      })
      sent.push(message)
      return HttpResponse.json({ message }, { status: 201 })
    }),
  )
  return renderApp(path)
}

const composer = () => screen.findByRole('textbox', { name: /^(Public reply|Internal note)$/ })

function stream() {
  const calls = vi.mocked(cable.join).mock.calls
  // The header's bell joins UserChannel as well.
  const [, , receive, options] = calls.findLast(([channel]) => channel === 'TicketChannel')!
  return {
    push: (data: TicketStreamMessage) => act(() => (receive as (d: unknown) => void)(data)),
    connect: () => act(() => options?.onConnected?.()),
  }
}

beforeEach(() => {
  posted = []
  perform.mockClear()
  unsubscribe.mockClear()
  vi.mocked(cable.join).mockReset().mockReturnValue({ perform, unsubscribe })
})

describe('ticket detail', () => {
  it('shows the description and the thread, with events on demand', async () => {
    setup({ messages: [messageFor(2, 'Try **restarting** it')] })

    expect(await screen.findByRole('heading', { name: /Ticket subject 1001/ })).toBeInTheDocument()
    expect(await screen.findByText('restarting')).toBeInTheDocument()
    expect(screen.getByText('It does not work.')).toBeInTheDocument()
    expect(screen.queryByText(/changed priority/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Show activity' }))
    expect(await screen.findByText(/changed priority from Low to High/)).toBeInTheDocument()
  })

  it('says when there is no such ticket', async () => {
    server.use(
      http.get('*/api/v1/tickets/77', () => HttpResponse.json({ error: 'not_found' }, { status: 404 })),
      http.get('*/api/v1/tickets/77/:rest', () => HttpResponse.json({ error: 'not_found' }, { status: 404 })),
    )
    setup({ path: '/app/tickets/77' })

    expect(await screen.findByText('Ticket not found')).toBeInTheDocument()
  })

  it('posts an internal note with internal: true, keeping the reply draft apart', async () => {
    setup()
    await userEvent.type(await composer(), 'for the customer')
    await userEvent.click(screen.getByRole('tab', { name: 'Internal note' }))
    expect(await composer()).toHaveValue('')
    await userEvent.type(await composer(), 'between us')
    await userEvent.click(screen.getByRole('button', { name: 'Add note' }))

    await waitFor(() => expect(posted).toEqual([{ body: 'between us', internal: true }]))
    expect(await screen.findByText('between us')).toBeInTheDocument()
    await waitFor(async () => expect(await composer()).toHaveValue(''))
    await userEvent.click(screen.getByRole('tab', { name: 'Public reply' }))
    expect(await composer()).toHaveValue('for the customer')
  })

  it('sends with mod+Enter and sets a status from the split button', async () => {
    setup()
    await userEvent.type(await composer(), 'one')
    await userEvent.keyboard('{Control>}{Enter}{/Control}')
    await waitFor(() => expect(posted).toHaveLength(1))

    await userEvent.type(await composer(), 'two')
    await userEvent.click(screen.getByRole('button', { name: 'Send and set status' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Solved' }))
    await waitFor(() => expect(posted[1]).toEqual({ body: 'two', internal: false, status: 'solved' }))
  })

  it.each([
    ['a 6 MB file', () => [new File([new Uint8Array(6 * 1024 * 1024)], 'big.log')], 'Attachments must be 5 MB or smaller'],
    ['a 6th file', () => Array.from({ length: 6 }, (_, i) => new File(['x'], `${i}.txt`)), 'At most 5 attachments'],
  ])('refuses %s before uploading', async (_, files, message) => {
    setup()
    await composer()

    await userEvent.upload(screen.getByLabelText('Attach files'), files())

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.queryByRole('button', { name: /^Remove / })).not.toBeInTheDocument()
    expect(posted).toEqual([])
  })

  it('uploads attachments as multipart, and shows the server errors inline', async () => {
    setup()
    server.use(
      http.post('*/api/v1/tickets/1001/messages', () =>
        HttpResponse.json({ errors: ['File type not allowed'] }, { status: 422 }),
      ),
    )
    // jsdom's FormData does not survive the trip to msw: look at what fetch was given.
    const fetch = vi.spyOn(window, 'fetch')
    await userEvent.type(await composer(), 'see attached')
    await userEvent.upload(screen.getByLabelText('Attach files'), new File(['x'], 'a.txt'))
    expect(screen.getByRole('button', { name: 'Remove a.txt' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('File type not allowed')
    expect(await composer()).toHaveValue('see attached')
    const form = fetch.mock.calls.find(([, init]) => init?.method === 'POST')![1]!.body as FormData
    expect([...form.keys()]).toEqual(['body', 'internal', 'attachments[]'])
    expect(form.get('internal')).toBe('false')
    expect((form.get('attachments[]') as File).name).toBe('a.txt')
  })

  it('changes status at once and rolls back with a toast on 422', async () => {
    const patch = gate()
    setup()
    server.use(
      http.patch('*/api/v1/tickets/1001', async () => {
        await patch.opened
        return HttpResponse.json({ errors: ['Status is not allowed'] }, { status: 422 })
      }),
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Status: Open' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Solved' }))

    expect(screen.getByRole('button', { name: 'Status: Solved' })).toBeInTheDocument()
    patch.open()
    expect(await screen.findByText('Status is not allowed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Status: Open' })).toBeInTheDocument()
  })

  it('adds and removes tags', async () => {
    const bodies: unknown[] = []
    setup({ ticket: ticketDetailFor(1001, { tags: ['vip'] }) })
    server.use(
      http.patch('*/api/v1/tickets/1001', async ({ request }) => {
        bodies.push(await request.json())
        return HttpResponse.json({ ticket: ticketDetailFor(1001) })
      }),
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Remove tag vip' }))
    await userEvent.type(screen.getByRole('combobox', { name: 'Add tag' }), 'Billing{Enter}')

    await waitFor(() => expect(bodies).toEqual([{ remove_tags: ['vip'] }, { add_tags: ['billing'] }]))
  })

  it("locks an agent out of someone else's ticket", async () => {
    setup({ ticket: ticketDetailFor(1001, { assignee: { id: 2, name: 'Priya Shah', avatar_color: null } }) })

    expect(await screen.findByRole('button', { name: 'Status: Open' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Send and set status' })).toBeDisabled()
  })

  it('hides the AI buttons when AI is off', async () => {
    setup()
    await composer()

    expect(screen.queryByRole('button', { name: 'Summarize' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Suggest reply' })).not.toBeInTheDocument()
  })

  it.each([
    ['unchanged', '', { body: 'Here is a fix.', internal: false, ai_generated: true }],
    ['edited', ' Thanks', { body: 'Here is a fix. Thanks', internal: false }],
  ])('drafts a suggested reply, sent %s', async (_, edit, body) => {
    setup({ ai: true })
    server.use(
      http.post('*/api/v1/tickets/1001/ai/suggest_reply', () => HttpResponse.json({ body: 'Here is a fix.' })),
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Suggest reply' }))
    await waitFor(async () => expect(await composer()).toHaveValue('Here is a fix.'))
    expect(posted).toEqual([])
    if (edit) await userEvent.type(await composer(), edit)
    await userEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => expect(posted).toEqual([body]))
  })

  it('shows a summary, and says when the AI is unavailable', async () => {
    setup({ ai: true })
    server.use(
      http.post('*/api/v1/tickets/1001/ai/summary', () => HttpResponse.json({ summary: 'Login is broken.' })),
      http.post('*/api/v1/tickets/1001/ai/suggest_reply', () =>
        HttpResponse.json({ error: 'ai_unavailable' }, { status: 502 }),
      ),
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Summarize' }))
    expect(await screen.findByText('Login is broken.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Suggest reply' }))
    expect(await screen.findByText('The AI assistant is unavailable right now.')).toBeInTheDocument()
  })

  it('inserts a canned response picked with #', async () => {
    let rendered: unknown
    setup()
    server.use(
      http.post('*/api/v1/canned_responses/5/render', async ({ request }) => {
        rendered = await request.json()
        return HttpResponse.json({ body: 'Hi Maria' })
      }),
    )
    await userEvent.type(await composer(), 'Note: #gre')
    await screen.findByRole('option', { name: /Greeting/ })
    await userEvent.keyboard('{Enter}')

    await waitFor(async () => expect(await composer()).toHaveValue('Note: Hi Maria'))
    expect(rendered).toEqual({ ticket_number: 1001 })
  })

  it('says when there are no canned responses, leaving Enter to the field', async () => {
    const list = gate()
    setup()
    server.use(
      http.get('*/api/v1/canned_responses', async () => {
        await list.opened
        return HttpResponse.json({ canned_responses: [] })
      }),
    )
    await userEvent.type(await composer(), '#')

    expect(screen.getByText('Loading…')).toBeInTheDocument()
    list.open()
    expect(await screen.findByText('No canned responses')).toBeInTheDocument()
    await userEvent.keyboard('{Enter}')
    expect(await composer()).toHaveValue('#\n')
  })

  it('says when canned responses fail to load, and retries', async () => {
    let fail = true
    setup()
    server.use(
      http.get('*/api/v1/canned_responses', () =>
        fail
          ? HttpResponse.json({ error: 'boom' }, { status: 500 })
          : HttpResponse.json({
              canned_responses: [{ id: 5, title: 'Greeting', body: 'Hi', shared: true, user_id: null }],
            }),
      ),
    )
    await userEvent.type(await composer(), '#')
    expect(await screen.findByRole('alert')).toHaveTextContent('Canned responses could not be loaded')

    fail = false
    // Reachable by keyboard: moving to it must not close the list.
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'Retry' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')

    expect(await screen.findByRole('option', { name: /Greeting/ })).toBeInTheDocument()
    expect(await composer()).toHaveFocus()
  })

  it.each([
    ['none match', 200, 'No matching teammates'],
    ['the list fails', 500, 'Teammates could not be loaded'],
  ])('says when %s for a mention', async (_, status, text) => {
    setup()
    server.use(http.get('*/api/v1/directory/users', () => HttpResponse.json(directoryFor([]), { status })))
    await composer()
    await userEvent.click(screen.getByRole('tab', { name: 'Internal note' }))
    await userEvent.type(await composer(), '@zz')

    expect(await screen.findByText(text)).toBeInTheDocument()
  })

  it('returns to Write when asked to reply or note', async () => {
    setup()
    await composer()
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }))
    await userEvent.keyboard('r')

    expect(screen.getByRole('button', { name: 'Write' })).toHaveAttribute('aria-pressed', 'true')
    await waitFor(async () => expect(await composer()).toHaveFocus())
  })

  it('shows loading and empty activity, and no tags', async () => {
    const history = gate()
    setup()
    server.use(
      http.get('*/api/v1/tickets/1001/events', async () => {
        await history.opened
        return HttpResponse.json({ events: [] })
      }),
    )
    await composer()
    expect(screen.getByText('No tags')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Show activity' }))

    expect(screen.getByLabelText('Loading activity')).toBeInTheDocument()
    history.open()
    expect(await screen.findByText('No activity')).toBeInTheDocument()
  })

  it('keeps a queued edit of the same field when the earlier one is refused', async () => {
    const first = gate()
    const second = gate()
    let requests = 0
    setup()
    server.use(
      http.patch('*/api/v1/tickets/1001', async () => {
        const earlier = ++requests === 1
        await (earlier ? first : second).opened
        return HttpResponse.json(
          { errors: [earlier ? 'First refused' : 'Second refused'] },
          { status: 422 },
        )
      }),
    )
    const pick = async (from: string, to: string) => {
      await userEvent.click(await screen.findByRole('button', { name: `Status: ${from}` }))
      await userEvent.click(screen.getByRole('menuitem', { name: to }))
    }
    await pick('Open', 'Pending')
    await pick('Pending', 'Solved')

    first.open()
    expect(await screen.findByText('First refused')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Status: Solved' })).toBeInTheDocument()
    second.open()
    expect(await screen.findByText('Second refused')).toBeInTheDocument()
    // Back to what the server last agreed to, not to the refused first choice.
    expect(screen.getByRole('button', { name: 'Status: Open' })).toBeInTheDocument()
  })

  it.each(['agent', 'lead'] as const)('completes @mentions for %s with the API handle', async (role) => {
    let asked: string | null = null
    setup({ role })
    server.use(
      http.get('*/api/v1/directory/users', ({ request }) => {
        asked = new URL(request.url).searchParams.get('role')
        return HttpResponse.json(
          directoryFor(
            asked === 'staff' ? [directoryUser(7, 'Sam Ortiz', { handle: 'sam.ortiz' })] : [],
          ),
        )
      }),
    )
    await composer()
    await userEvent.click(screen.getByRole('tab', { name: 'Internal note' }))
    await userEvent.type(await composer(), 'ping @sa')
    await userEvent.click(await screen.findByRole('option', { name: /Sam Ortiz/ }))

    expect(await composer()).toHaveValue('ping @sam.ortiz ')
    expect(asked).toBe('staff')
  })

  it('announces presence and shows who else is here', async () => {
    setup()
    await composer()
    const { push, connect } = stream()
    connect()
    expect(perform).toHaveBeenLastCalledWith('presence', { state: 'viewing' })

    push({ type: 'presence', user: { id: 3, name: 'Dana Kim', avatar_color: null }, state: 'typing' })
    expect(screen.queryByText('Dana is typing…')).not.toBeInTheDocument()
    push({ type: 'presence', user: { id: 2, name: 'Priya Shah', avatar_color: null }, state: 'typing' })
    expect(screen.getByText('Priya is typing…')).toBeInTheDocument()
    push({ type: 'presence', user: { id: 2, name: 'Priya Shah', avatar_color: null }, state: 'left' })
    expect(screen.queryByText(/Priya is/)).not.toBeInTheDocument()

    perform.mockClear()
    await userEvent.type(await composer(), 'hello')
    expect(perform.mock.calls).toEqual([['presence', { state: 'typing' }]])
  })

  it('says it left when the page closes', async () => {
    const { router } = setup()
    await composer()

    await act(() => router.navigate('/app/dashboard'))

    expect(perform).toHaveBeenLastCalledWith('presence', { state: 'left' })
    expect(unsubscribe).toHaveBeenCalled()
  })

  it('adds live messages and changes from the ticket channel', async () => {
    setup()
    await composer()
    const { push } = stream()

    push({
      type: 'ticket.updated',
      ticket: ticketDetailFor(1001, { status: 'pending' }),
      messages: [messageFor(5, 'Live reply')],
      events: [],
    })

    expect(await screen.findByText('Live reply')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Status: Pending' })).toBeInTheDocument()
  })

  it('switches composer with r and n, and goes back to the queue with Esc', async () => {
    const { router } = setup({ path: '/app/tickets?status=open' })
    server.use(
      http.get('*/api/v1/tickets', () =>
        HttpResponse.json({ tickets: [ticketDetailFor(1001)], meta: { page: 1, pages: 1, count: 1 } }),
      ),
    )
    await userEvent.click(await screen.findByRole('link', { name: 'Ticket subject 1001' }))
    const box = await composer()

    await userEvent.keyboard('n')
    await waitFor(async () => expect(await composer()).toHaveFocus())
    expect(screen.getByRole('tab', { name: 'Internal note' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(await composer(), { key: 'Escape' })
    expect(box).not.toHaveFocus()
    await userEvent.keyboard('r')
    expect(screen.getByRole('tab', { name: 'Public reply' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(await composer(), { key: 'Escape' })
    await userEvent.keyboard('{Escape}')

    await waitFor(() => expect(router.state.location.search).toBe('?status=open'))
    expect(router.state.location.pathname).toBe('/app/tickets')
  })

  it('lists the requester’s other tickets and their rating', async () => {
    setup({ ticket: ticketDetailFor(1001, { csat_score: 4, csat_comment: 'Quick' }) })
    server.use(
      http.get('*/api/v1/tickets', () =>
        HttpResponse.json({
          tickets: [ticketDetailFor(1001), ticketDetailFor(900)],
          meta: { page: 1, pages: 1, count: 2 },
        }),
      ),
    )
    const card = await screen.findByRole('region', { name: 'Requester' })

    expect(await within(card).findByRole('link', { name: /Ticket subject 900/ })).toBeInTheDocument()
    expect(within(card).queryByRole('link', { name: /Ticket subject 1001/ })).not.toBeInTheDocument()
    expect(screen.getByText('4 out of 5')).toBeInTheDocument()
  })
})
