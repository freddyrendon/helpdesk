import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cable } from '@/lib/cable'
import type { Notification, NotificationList, UserMessage } from '@/lib/types'
import { meFor, notificationFor } from '@/test/fixtures'
import { gate } from '@/test/gate'
import { renderApp } from '@/test/render'
import { server } from '@/test/server'

vi.mock('@/lib/cable', () => ({
  resetCable: vi.fn(),
  cable: { subscribe: vi.fn(() => () => {}), join: vi.fn(() => ({ perform: vi.fn(), unsubscribe: vi.fn() })) },
}))

let items: Notification[] = []
let unread = 0
let posted: unknown[] = []
let fetches = 0

interface Options {
  notifications?: Notification[]
  unreadCount?: number
  path?: string
}

/** A stateful stand-in for the notifications endpoints. */
function setup({ notifications = [], unreadCount, path = '/app/dashboard' }: Options = {}) {
  items = notifications
  unread = unreadCount ?? notifications.filter((each) => !each.read_at).length
  server.use(
    http.get('*/api/v1/me', () => HttpResponse.json(meFor('agent'))),
    http.get('*/api/v1/notifications', () => {
      fetches += 1
      return HttpResponse.json<NotificationList>({ notifications: items, meta: { unread_count: unread } })
    }),
    http.post('*/api/v1/notifications/read', async ({ request }) => {
      const body = (await request.json()) as { ids?: number[]; all?: boolean }
      posted.push(body)
      const read = (each: Notification) => body.all || body.ids?.includes(each.id)
      const marked = items.filter((each) => !each.read_at && read(each)).length
      items = items.map((each) =>
        read(each) ? { ...each, read_at: '2026-12-22T00:00:00Z' } : each,
      )
      unread = body.all ? 0 : unread - marked
      return HttpResponse.json({ unread_count: unread })
    }),
  )
  return renderApp(path)
}

const bell = (count = 0) =>
  screen.findByRole('button', { name: count ? `Notifications, ${count} unread` : 'Notifications' })

function subscription() {
  const call = vi.mocked(cable.join).mock.calls.findLast(([channel]) => channel === 'UserChannel')
  if (!call) throw new Error('not subscribed to UserChannel')
  const [, , receive, options] = call
  return {
    push(notification: Notification) {
      items = [notification, ...items]
      unread += 1
      const message: UserMessage = { type: 'notification.created', notification }
      act(() => (receive as (data: unknown) => void)(message))
    },
    /** The server confirmed the subscription, the first time or after a drop. */
    connect: () => act(() => options?.onConnected?.()),
  }
}

beforeEach(() => {
  posted = []
  fetches = 0
  vi.mocked(cable.join).mockClear()
})
afterEach(() => act(() => void toast.dismiss()))

describe('notification bell', () => {
  it('increments the badge when a notification arrives on the user channel', async () => {
    setup({ notifications: [notificationFor(1)] })
    await bell(1)

    subscription().push(notificationFor(2, { kind: 'replied' }))

    expect(within(await bell(2)).getByText('2')).toBeInTheDocument()
  })

  it('counts a redelivered notification once', async () => {
    setup({ notifications: [notificationFor(1)] })
    await bell(1)
    const user = subscription()

    user.push(notificationFor(2))
    user.push(notificationFor(2))

    expect(await bell(2)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Notifications, 3 unread' })).not.toBeInTheDocument()
  })

  it('keeps a notification that arrives while the first load is in flight', async () => {
    const first = gate()
    setup()
    let calls = 0
    server.use(
      http.get('*/api/v1/notifications', async () => {
        calls += 1
        if (calls > 1) {
          return HttpResponse.json({ notifications: [notificationFor(3)], meta: { unread_count: 1 } })
        }
        await first.opened
        return HttpResponse.json({ notifications: [], meta: { unread_count: 0 } })
      }),
    )
    await bell()
    await waitFor(() => expect(calls).toBe(1))

    subscription().push(notificationFor(3))
    await waitFor(() => expect(calls).toBe(2))
    first.open()

    expect(await bell(1)).toBeInTheDocument()
  })

  it('caps the badge at 9+', async () => {
    setup({ notifications: [notificationFor(1)], unreadCount: 12 })

    expect(within(await bell(12)).getByText('9+')).toBeInTheDocument()
  })

  it('refetches each time the subscription is confirmed', async () => {
    setup()
    await bell()
    await waitFor(() => expect(fetches).toBe(1))
    items = [notificationFor(1)]
    unread = 1

    subscription().connect()

    expect(await bell(1)).toBeInTheDocument()
  })

  it('asks again if the subscription is confirmed while the first load is in flight', async () => {
    const first = gate()
    setup()
    let calls = 0
    server.use(
      http.get('*/api/v1/notifications', async () => {
        calls += 1
        if (calls > 1) {
          return HttpResponse.json({ notifications: [notificationFor(3)], meta: { unread_count: 1 } })
        }
        // Answered before the notification existed, delivered after.
        await first.opened
        return HttpResponse.json({ notifications: [], meta: { unread_count: 0 } })
      }),
    )
    await bell()
    await waitFor(() => expect(calls).toBe(1))

    subscription().connect()
    await waitFor(() => expect(calls).toBe(2))
    first.open()

    expect(await bell(1)).toBeInTheDocument()
  })

  it.each([
    ['assigned', {}, 'Priya Shah assigned you #1005'],
    ['sla_breached', { sla: 'first_response' as const }, 'First response SLA breached on #1005'],
  ])('toasts a live %s notification', async (kind, data, text) => {
    setup()
    await bell()

    subscription().push(notificationFor(5, { kind: kind as Notification['kind'], data: { actor: { id: 2, name: 'Priya Shah' }, ...data } }))

    expect(await screen.findByText(text)).toBeInTheDocument()
  })

  it('marks read and opens the ticket from the toast\'s "View" action', async () => {
    const { router } = setup()
    await bell()
    const user = userEvent.setup()
    subscription().push(notificationFor(5))
    await bell(1)

    await user.click(await screen.findByRole('button', { name: 'View' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/tickets/1005'))
    await waitFor(() => expect(posted).toEqual([{ ids: [5] }]))
    expect(await bell()).toBeInTheDocument()
  })

  it('restores an item when marking it read fails', async () => {
    const reply = gate()
    setup({ notifications: [notificationFor(1)] })
    const user = userEvent.setup()
    await user.click(await bell(1))
    const item = await screen.findByRole('link', { name: /assigned you #1001/ })
    // No refetch may help out: only the rollback can bring the count back.
    server.use(
      http.get('*/api/v1/notifications', () => HttpResponse.json({ error: 'down' }, { status: 500 })),
      http.post('*/api/v1/notifications/read', async () => {
        await reply.opened
        return HttpResponse.json({ errors: ['Nope'] }, { status: 422 })
      }),
    )

    await user.click(item)
    expect(await bell()).toBeInTheDocument()
    reply.open()

    expect(await screen.findByText('Nope')).toBeInTheDocument()
    expect(await bell(1)).toBeInTheDocument()
  })

  it('does not toast the backlog or other kinds', async () => {
    setup({ notifications: [notificationFor(1)] })
    await bell(1)

    subscription().push(notificationFor(2, { kind: 'replied' }))

    await bell(2)
    expect(screen.queryByText(/assigned you|replied on/)).not.toBeInTheDocument()
  })

  it('lists the latest ten with their text, and closes on Escape back to the bell', async () => {
    const many = Array.from({ length: 12 }, (_, index) => notificationFor(index + 1))
    many[0] = notificationFor(1, {
      kind: 'replied',
      data: { actor: { id: 2, name: 'Priya Shah' }, internal: true, excerpt: 'Please check' },
    })
    setup({ notifications: many })
    const user = userEvent.setup()

    await user.click(await bell(12))

    const popover = screen.getByRole('dialog', { name: 'Notifications' })
    expect(await within(popover).findAllByRole('listitem')).toHaveLength(10)
    expect(within(popover).getByText('Priya Shah added a note on #1001')).toBeInTheDocument()
    expect(within(popover).getByText('Please check')).toBeInTheDocument()
    expect(popover).toContainElement(document.activeElement as HTMLElement)

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await bell(12)).toHaveFocus()
  })

  it('marks an item read and opens its ticket', async () => {
    const { router } = setup({ notifications: [notificationFor(1)] })
    const user = userEvent.setup()
    await user.click(await bell(1))

    await user.click(await screen.findByRole('link', { name: /assigned you #1001/ }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/tickets/1001'))
    await waitFor(() => expect(posted).toEqual([{ ids: [1] }]))
    expect(await bell()).toBeInTheDocument()
  })

  it('posts {all: true} and zeroes the badge on "Mark all read"', async () => {
    setup({ notifications: [notificationFor(1), notificationFor(2)] })
    const user = userEvent.setup()
    await user.click(await bell(2))

    await user.click(await screen.findByRole('button', { name: 'Mark all read' }))

    await waitFor(() => expect(posted).toEqual([{ all: true }]))
    expect(screen.queryByText('Unread')).not.toBeInTheDocument()
    // The button disables itself; focus moves to the popover rather than falling out.
    expect(screen.getByRole('dialog')).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(await bell()).toHaveFocus()
  })

  it('zeroes the badge at once and rolls back when "Mark all read" fails', async () => {
    const reply = gate()
    setup({ notifications: [notificationFor(1)], unreadCount: 3 })
    const user = userEvent.setup()
    await user.click(await bell(3))
    // No refetch may help out: only the rollback can bring the count back.
    server.use(
      http.get('*/api/v1/notifications', () => HttpResponse.json({ error: 'down' }, { status: 500 })),
      http.post('*/api/v1/notifications/read', async () => {
        await reply.opened
        return HttpResponse.json({ errors: ['Nope'] }, { status: 422 })
      }),
    )

    await user.click(await screen.findByRole('button', { name: 'Mark all read' }))

    await waitFor(() => expect(screen.queryByText('Unread')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Mark all read' })).toBeDisabled()
    reply.open()

    expect(await screen.findByText('Nope')).toBeInTheDocument()
    expect(await screen.findByText('Unread')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(await bell(3)).toBeInTheDocument()
  })

  it('shows empty and error states', async () => {
    setup()
    server.use(
      http.get('*/api/v1/notifications', () => HttpResponse.json({ error: 'boom' }, { status: 500 })),
    )
    const user = userEvent.setup()
    await user.click(await bell())
    expect(await screen.findByRole('alert')).toHaveTextContent('could not load')

    server.use(
      http.get('*/api/v1/notifications', () =>
        HttpResponse.json({ notifications: [], meta: { unread_count: 0 } }),
      ),
    )
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('No notifications yet')).toBeInTheDocument()
  })
})

describe('notifications page', () => {
  const PATH = '/app/notifications'
  const many = () =>
    Array.from({ length: 25 }, (_, index) =>
      notificationFor(index + 1, index < 3 ? {} : { read_at: '2026-12-21T13:00:00Z' }),
    )
  const page = () => screen.findByRole('region', { name: 'Notifications' })

  it('pages through everything twenty at a time', async () => {
    const { router } = setup({ notifications: many(), path: PATH })
    const user = userEvent.setup()
    await waitFor(async () => expect(within(await page()).getAllByRole('listitem')).toHaveLength(20))

    await user.click(screen.getByRole('button', { name: 'Next page' }))

    expect(within(await page()).getAllByRole('listitem')).toHaveLength(5)
    expect(router.state.location.search).toBe('?page=2')
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument()
  })

  it('moves focus to the heading when a pager button disables itself', async () => {
    const forty5 = Array.from({ length: 45 }, (_, index) => notificationFor(index + 1))
    setup({ notifications: forty5, path: PATH })
    const user = userEvent.setup()
    await screen.findByText('Page 1 of 3')
    const heading = screen.getByRole('heading', { name: 'Notifications' })
    const next = screen.getByRole('button', { name: 'Next page' })
    const previous = screen.getByRole('button', { name: 'Previous page' })

    await user.click(next)
    expect(next).toHaveFocus()
    await user.click(next)
    expect(heading).toHaveFocus()

    await user.click(previous)
    expect(previous).toHaveFocus()
    await user.click(previous)
    expect(heading).toHaveFocus()
  })

  it('filters to unread, and says when there is nothing left', async () => {
    const { router } = setup({ notifications: many(), path: PATH })
    const user = userEvent.setup()
    await screen.findByText('Page 1 of 2')

    await user.click(screen.getByRole('radio', { name: 'Unread' }))

    expect(within(await page()).getAllByRole('listitem')).toHaveLength(3)
    expect(router.state.location.search).toBe('?filter=unread')

    await user.click(screen.getByRole('button', { name: 'Mark all read' }))

    expect(await screen.findByText('You are all caught up')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Notifications' })).toHaveFocus()
  })
})
