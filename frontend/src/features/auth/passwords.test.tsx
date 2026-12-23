import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { meFor } from '@/test/fixtures'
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

const INVITE = { name: 'Jo Park', email: 'jo@acme.test', organization: { name: 'Acme Cloud', slug: 'acme-cloud' } }
const INVALID = 'This link is invalid or has expired'
const TOO_MANY = 'Too many attempts, try again in a minute'
const failure = (status: number, body: object) => () => HttpResponse.json(body, { status })

/** Records the bodies posted to `path` and answers with `reply`. */
function capture(method: 'post' | 'put', path: string, reply: () => Response) {
  const bodies: unknown[] = []
  server.use(
    http[method](`*/api/v1/${path}`, async ({ request }) => {
      bodies.push(await request.json())
      return reply()
    }),
  )
  return bodies
}

const lookup = (reply: () => Response = () => HttpResponse.json({ invitation: INVITE })) =>
  capture('post', 'invitations/lookup', reply)

async function choosePassword(submit: string, password = 'hunter2hunter2', again = password) {
  await userEvent.type(await screen.findByLabelText('New password'), password)
  await userEvent.type(screen.getByLabelText('Confirm password'), again)
  await userEvent.click(screen.getByRole('button', { name: submit }))
}

const referrer = () => document.querySelector('meta[name="referrer"]')?.getAttribute('content')

describe('accept invitation', () => {
  it('takes the token out of the URL and keeps the referrer quiet while open', async () => {
    const bodies = lookup()
    const { router } = renderApp('/accept-invite?token=sekret')

    expect(
      await screen.findByText('Join Acme Cloud as Jo Park (jo@acme.test)'),
    ).toBeInTheDocument()
    expect(bodies).toEqual([{ token: 'sekret' }])
    expect(router.state.location.search).toBe('')
    expect(router.state.historyAction).toBe('REPLACE')
    expect(referrer()).toBe('no-referrer')

    await router.navigate('/login')
    await screen.findByRole('heading', { level: 1, name: 'Log in' })
    expect(referrer()).toBeUndefined()
  })

  it('waits for the CSRF cookie before looking up a direct landing', async () => {
    const held = gate()
    let asked = false
    server.use(
      http.get('*/api/v1/config', async () => {
        asked = true
        await held.opened
        return HttpResponse.json({ ai_enabled: false, demo_enabled: true })
      }),
    )
    const bodies = lookup()
    renderApp('/accept-invite?token=sekret')

    await waitFor(() => expect(asked).toBe(true))
    expect(screen.getByRole('status')).toHaveTextContent('Loading')
    expect(bodies).toHaveLength(0)
    held.open()

    await waitFor(() => expect(bodies).toHaveLength(1))
  })

  it.each([
    ['agent', '/app/tickets'],
    ['customer', '/o/acme-cloud'],
  ] as const)('signs a %s in and lands them at home', async (role, home) => {
    lookup()
    const held = gate()
    const bodies: unknown[] = []
    server.use(
      http.post('*/api/v1/invitations/accept', async ({ request }) => {
        bodies.push(await request.json())
        await held.opened
        server.use(http.get('*/api/v1/me', () => HttpResponse.json(meFor(role))))
        return HttpResponse.json(meFor(role))
      }),
    )
    const { router } = renderApp('/accept-invite?token=sekret')

    await choosePassword('Set password and join')
    expect(screen.getByRole('button', { name: 'Set password and join' })).toBeDisabled()
    held.open()

    await waitFor(() => expect(router.state.location.pathname).toBe(home))
    expect(bodies).toEqual([
      { token: 'sekret', password: 'hunter2hunter2', password_confirmation: 'hunter2hunter2' },
    ])
  })

  it('checks the password before sending it', async () => {
    lookup()
    const bodies = capture('post', 'invitations/accept', () => HttpResponse.json(meFor('agent')))
    renderApp('/accept-invite?token=sekret')

    await choosePassword('Set password and join', 'short', 'other')

    expect(await screen.findByText('Use at least 8 characters')).toBeInTheDocument()
    expect(screen.getByText('The passwords do not match')).toBeInTheDocument()
    expect(bodies).toHaveLength(0)
  })

  it.each([
    [422, { errors: ['Password is too common'] }, 'Password is too common'],
    [429, { error: 'rate_limited' }, TOO_MANY],
    [404, { error: 'not_found' }, INVALID],
  ])('explains a %s on accept', async (status, body, message) => {
    lookup()
    capture('post', 'invitations/accept', failure(status, body))
    renderApp('/accept-invite?token=sekret')

    await choosePassword('Set password and join')

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })

  it.each([
    [404, { error: 'not_found' }, INVALID],
    [429, { error: 'rate_limited' }, TOO_MANY],
  ])('explains a %s on lookup', async (status, body, message) => {
    lookup(failure(status, body))
    renderApp('/accept-invite?token=sekret')

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
  })

  it('treats a link with no token as invalid', async () => {
    renderApp('/accept-invite')

    expect(await screen.findByRole('alert')).toHaveTextContent(INVALID)
  })
})

describe('reset password', () => {
  it('sets the password and offers to sign in', async () => {
    const bodies = capture('put', 'passwords', () => new HttpResponse(null, { status: 204 }))
    const { router } = renderApp('/reset-password?token=sekret')

    await choosePassword('Set new password')

    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
    expect(bodies).toEqual([
      { token: 'sekret', password: 'hunter2hunter2', password_confirmation: 'hunter2hunter2' },
    ])
    expect(router.state.location.search).toBe('')
    expect(referrer()).toBe('no-referrer')
  })

  it.each([
    [422, { errors: ['Password is too short'] }, 'Password is too short'],
    [429, { error: 'rate_limited' }, TOO_MANY],
    [404, { error: 'not_found' }, INVALID],
  ])('explains a %s', async (status, body, message) => {
    capture('put', 'passwords', failure(status, body))
    renderApp('/reset-password?token=sekret')

    await choosePassword('Set new password')

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })
})

describe('forgot password', () => {
  it('is linked from the sign-in screen and always answers the same way', async () => {
    const bodies = capture('post', 'passwords', () => new HttpResponse(null, { status: 202 }))
    const { router } = renderApp('/login')

    await userEvent.click(await screen.findByRole('link', { name: 'Forgot password?' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Forgot password' }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/forgot-password')
    expect(await screen.findByText(/emails land in the admin Outbox/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Email'), 'who@acme.test')
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }))

    expect(await screen.findByRole('status')).toHaveTextContent(
      "If an account exists, we've sent a link.",
    )
    expect(bodies).toEqual([{ email: 'who@acme.test' }])
  })

  it('says when there have been too many attempts', async () => {
    capture('post', 'passwords', failure(429, { error: 'rate_limited' }))
    renderApp('/forgot-password')

    await userEvent.type(await screen.findByLabelText('Email'), 'who@acme.test')
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(TOO_MANY)
  })
})
