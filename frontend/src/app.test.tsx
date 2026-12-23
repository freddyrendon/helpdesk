import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { resetCable } from '@/lib/cable'
import { registerCommand } from '@/lib/commands'
import type { Role } from '@/lib/types'
import { adminHandlers } from '@/test/admin'
import { meFor, PERSONA_NAMES } from '@/test/fixtures'
import { renderApp } from '@/test/render'
import { server } from '@/test/server'
import { routes } from './router'

vi.mock('@/lib/cable', () => ({
  resetCable: vi.fn(),
  cable: {
    subscribe: vi.fn(() => () => {}),
    join: vi.fn(() => ({ perform: vi.fn(), unsubscribe: vi.fn() })),
  },
}))

const signedInAs = (role: Role, options?: { sandbox?: boolean }) =>
  server.use(http.get('*/api/v1/me', () => HttpResponse.json(meFor(role, options))))

/** Records the JSON body of each POST to `path` and answers with `reply`. */
function capture(path: string, reply: (body: never) => Response) {
  const bodies: unknown[] = []
  server.use(
    http.post(`*/api/v1${path}`, async ({ request }) => {
      const body = await request.json()
      bodies.push(body)
      return reply(body as never)
    }),
  )
  return bodies
}

const personaReply = ({ role }: { role: Role }) => HttpResponse.json(meFor(role))

afterEach(() => vi.mocked(resetCable).mockClear())

describe('demo landing', () => {
  it('offers four personas, the cold-start note and project links', async () => {
    renderApp('/demo')
    await screen.findByRole('heading', { level: 1 })

    for (const name of Object.values(PERSONA_NAMES)) {
      expect(screen.getByRole('button', { name: new RegExp(name) })).toBeInTheDocument()
    }
    expect(screen.getByText(/first load may take ~30s on the free tier/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /github/i })).toHaveAttribute(
      'href',
      'https://github.com/freddyrendon/helpdesk',
    )
    expect(screen.getByRole('link', { name: /api docs/i })).toHaveAttribute('href', '/api-docs')
  })

  it('posts the agent role and opens the ticket queue', async () => {
    const bodies = capture('/demo', personaReply)
    signedInAs('agent')
    const { router } = renderApp('/demo')

    await userEvent.click(await screen.findByRole('button', { name: /Dana Kim/ }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/tickets'))
    expect(bodies).toEqual([{ role: 'agent' }])
    expect(await screen.findByRole('heading', { level: 1, name: 'Tickets' })).toBeInTheDocument()
  })

  it('sends the customer to their portal', async () => {
    capture('/demo', personaReply)
    signedInAs('customer')
    const { router } = renderApp('/demo')

    await userEvent.click(await screen.findByRole('button', { name: /Maria Lopez/ }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme-cloud'))
  })

  it('fetches the config, which sets the CSRF cookie, before posting', async () => {
    const calls: string[] = []
    server.use(
      http.get('*/api/v1/config', () => {
        calls.push('config')
        return HttpResponse.json({ ai_enabled: false, demo_enabled: true })
      }),
    )
    capture('/demo', (body) => {
      calls.push('demo')
      return personaReply(body)
    })
    signedInAs('agent')
    renderApp('/demo')

    await userEvent.click(await screen.findByRole('button', { name: /Dana Kim/ }))

    await waitFor(() => expect(calls).toEqual(['config', 'demo']))
  })

  it('explains a rate limit', async () => {
    capture('/demo', () => HttpResponse.json({ error: 'rate_limited' }, { status: 429 }))
    const { router } = renderApp('/demo')

    await userEvent.click(await screen.findByRole('button', { name: /Dana Kim/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/too many/i)
    expect(router.state.location.pathname).toBe('/demo')
  })
})

describe('session', () => {
  it('returns to the demo with a toast when the sandbox expires', async () => {
    signedInAs('agent')
    const { router } = renderApp('/app/tickets')
    await screen.findByRole('heading', { level: 1, name: 'Tickets' })

    act(() => {
      window.dispatchEvent(new CustomEvent('helpdesk:session-expired'))
    })

    await waitFor(() => expect(router.state.location.pathname).toBe('/demo'))
    expect(
      await screen.findByText("Your demo session expired — here's a fresh one"),
    ).toBeInTheDocument()
    expect(resetCable).toHaveBeenCalled()
  })

  it('signs out, drops the socket and lands on the demo', async () => {
    let signedOut = false
    signedInAs('agent')
    server.use(
      http.delete('*/api/v1/session', () => {
        signedOut = true
        // As the server would: a guard still mounted may ask again.
        server.use(
          http.get('*/api/v1/me', () => HttpResponse.json({ error: 'unauthenticated' }, { status: 401 })),
        )
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { router, client } = renderApp('/app/tickets')

    await userEvent.click(await screen.findByRole('button', { name: /switch role/i }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/demo'))
    expect(signedOut).toBe(true)
    expect(resetCable).toHaveBeenCalled()
    // The cache is dropped just after the navigation lands.
    await waitFor(() => expect(client.getQueryData(['me'])).toBeUndefined())
  })
})

describe('route guards', () => {
  it.each(['/app/tickets', '/o/acme-cloud/tickets/new'])(
    'sends an anonymous visitor on %s to the demo',
    async (path) => {
      const { router } = renderApp(path)

      await waitFor(() => expect(router.state.location.pathname).toBe('/demo'))
    },
  )

  it('sends a customer on a staff page to their portal', async () => {
    signedInAs('customer')
    const { router } = renderApp('/app/admin')

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme-cloud'))
  })

  it.each(['/o/acme-cloud/tickets/new', '/o/acme-cloud/tickets/1001'])(
    'sends staff on %s to the queue',
    async (path) => {
      signedInAs('agent')
      const { router } = renderApp(path)

      await waitFor(() => expect(router.state.location.pathname).toBe('/app/tickets'))
    },
  )

  it("keeps a customer out of another organization's tickets", async () => {
    signedInAs('customer')
    const { router } = renderApp('/o/globex/tickets/new')

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme-cloud'))
  })

  it('leaves the public help center open', async () => {
    const { router } = renderApp('/o/acme-cloud/kb')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Knowledge base' }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/o/acme-cloud/kb')
  })

  it('offers a retry when the account cannot be loaded', async () => {
    server.use(http.get('*/api/v1/me', () => new HttpResponse(null, { status: 500 })))
    renderApp('/app/tickets')

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})

describe('role switcher', () => {
  it('lists the four personas and switches through /demo/switch', async () => {
    signedInAs('admin')
    server.use(...adminHandlers)
    const bodies = capture('/demo/switch', personaReply)
    const { router } = renderApp('/app/admin/users')

    await userEvent.click(await screen.findByRole('button', { name: /switch role/i }))

    const items = screen.getAllByRole('menuitemradio')
    expect(items).toHaveLength(4)
    for (const [index, name] of Object.values(PERSONA_NAMES).entries()) {
      expect(items[index]).toHaveTextContent(name)
    }
    expect(items[0]).toBeChecked()

    signedInAs('agent')
    await userEvent.click(items[2])

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/tickets'))
    expect(bodies).toEqual([{ role: 'agent' }])
    expect(resetCable).toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: /Dana Kim/ })).toBeInTheDocument()
  })

  it('lets the customer persona switch back from the portal', async () => {
    signedInAs('customer')
    capture('/demo/switch', personaReply)
    const { router } = renderApp('/o/acme-cloud')

    await userEvent.click(await screen.findByRole('button', { name: /switch role/i }))
    signedInAs('admin')
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Alex Morgan/ }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/tickets'))
  })

  it('offers no personas outside a demo sandbox', async () => {
    signedInAs('admin', { sandbox: false })
    renderApp('/app/tickets')

    await userEvent.click(await screen.findByRole('button', { name: /account/i }))

    expect(screen.queryByRole('menuitemradio')).not.toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeInTheDocument()
  })
})

describe('command palette', () => {
  it('opens on ⌘K / Ctrl K with its title inside the dialog', async () => {
    signedInAs('agent')
    renderApp('/app/tickets')
    await screen.findByRole('heading', { level: 1, name: 'Tickets' })

    await userEvent.keyboard('{Control>}k{/Control}')

    const dialog = await screen.findByRole('dialog', { name: 'Command Palette' })
    expect(within(dialog).getByText('Command Palette')).toBeInTheDocument()
    expect(within(dialog).getByRole('combobox')).toHaveFocus()
  })

  it('closes again on ⌘K / Ctrl K', async () => {
    signedInAs('agent')
    renderApp('/app/tickets')
    await screen.findByRole('heading', { level: 1, name: 'Tickets' })

    await userEvent.keyboard('{Control>}k{/Control}')
    await screen.findByRole('dialog')
    await userEvent.keyboard('{Control>}k{/Control}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('opens from the header button and navigates', async () => {
    signedInAs('agent')
    const { router } = renderApp('/app/tickets')

    await userEvent.click(await screen.findByRole('button', { name: 'Open command palette' }))
    await userEvent.click(screen.getByRole('option', { name: /Go to dashboard/ }))

    expect(router.state.location.pathname).toBe('/app/analytics')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('runs registered commands until they are unregistered', async () => {
    const run = vi.fn()
    const unregister = registerCommand({ id: 'test', label: 'Do the thing', shortcut: 'X', run })
    signedInAs('agent')
    renderApp('/app/tickets')

    await userEvent.click(await screen.findByRole('button', { name: 'Open command palette' }))
    await userEvent.click(screen.getByRole('option', { name: /Do the thing/ }))
    expect(run).toHaveBeenCalledOnce()

    act(() => unregister())
    await userEvent.keyboard('{Control>}k{/Control}')
    expect(screen.queryByRole('option', { name: /Do the thing/ })).not.toBeInTheDocument()
  })
})

describe('sign in and sign up', () => {
  it('logs in and opens the queue', async () => {
    const bodies = capture('/session', () => HttpResponse.json(meFor('agent')))
    signedInAs('agent')
    const { router } = renderApp('/login')

    await userEvent.type(await screen.findByLabelText('Email'), 'dana@acme.test')
    await userEvent.type(screen.getByLabelText('Password'), 'password123')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/tickets'))
    expect(bodies).toEqual([{ email: 'dana@acme.test', password: 'password123' }])
  })

  it.each([
    [401, 'invalid_credentials', /wrong email or password/i],
    [429, 'rate_limited', /too many/i],
  ])('explains a %i', async (status, error, message) => {
    capture('/session', () => HttpResponse.json({ error }, { status }))
    renderApp('/login')

    await userEvent.type(await screen.findByLabelText('Email'), 'dana@acme.test')
    await userEvent.type(screen.getByLabelText('Password'), 'nope')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })

  it('validates before posting', async () => {
    renderApp('/login')

    await userEvent.click(await screen.findByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('Enter your email')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
  })

  it('points to the demo where new workspaces are turned off', async () => {
    server.use(
      http.get('*/api/v1/config', () =>
        HttpResponse.json({ ai_enabled: false, demo_enabled: true, signups_enabled: false }),
      ),
    )
    const { router } = renderApp('/signup')

    expect(await screen.findByText(/new workspaces is turned off/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create workspace' })).not.toBeInTheDocument()

    await act(() => router.navigate('/login'))
    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Create a workspace' })).not.toBeInTheDocument()

    await act(() => router.navigate('/demo'))
    expect(await screen.findByRole('link', { name: 'Log in' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sign up' })).not.toBeInTheDocument()
  })

  it('creates a workspace and shows server validation errors', async () => {
    let fail = true
    const bodies = capture('/registrations', () =>
      fail
        ? HttpResponse.json({ errors: ['Email has already been taken'] }, { status: 422 })
        : HttpResponse.json(meFor('admin'), { status: 201 }),
    )
    signedInAs('admin')
    const { router } = renderApp('/signup')

    await userEvent.type(await screen.findByLabelText('Workspace name'), 'Acme Cloud')
    await userEvent.type(screen.getByLabelText('Your name'), 'Alex Morgan')
    await userEvent.type(screen.getByLabelText('Email'), 'alex@acme.test')
    await userEvent.type(screen.getByLabelText('Password'), 'password123')
    await userEvent.click(screen.getByRole('button', { name: 'Create workspace' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Email has already been taken')

    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Create workspace' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/tickets'))
    expect(bodies[0]).toEqual({
      organization_name: 'Acme Cloud',
      name: 'Alex Morgan',
      email: 'alex@acme.test',
      password: 'password123',
    })
  })
})

describe('shells and errors', () => {
  it('gives the portal a skip link', async () => {
    renderApp('/o/acme-cloud/kb')

    expect(await screen.findByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main')
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main')
  })

  it('shows a friendly page when a route crashes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    function Boom(): never {
      throw new Error('boom')
    }
    const { element, errorElement } = routes[0]
    renderApp('/boom', [{ element, errorElement, children: [{ path: '/boom', element: <Boom /> }] }])

    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to tickets' })).toHaveAttribute(
      'href',
      '/app/tickets',
    )
  })
})
