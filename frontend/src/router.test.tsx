import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { adminHandlers } from '@/test/admin'
import { meFor } from '@/test/fixtures'
import { renderApp } from '@/test/render'
import { server } from '@/test/server'

/** Renders `path` signed in as whoever may see it. */
function renderAt(path: string) {
  const customerPage = /^\/o\/[^/]+\/tickets/.test(path)
  server.use(
    ...adminHandlers,
    http.get('*/api/v1/me', () => HttpResponse.json(meFor(customerPage ? 'customer' : 'admin'))),
  )
  return renderApp(path.replace(/^\/o\/acme(?=\/|$)/, '/o/acme-cloud')).router
}

describe('router', () => {
  it.each([
    ['/login', 'Log in'],
    ['/signup', 'Sign up'],
    ['/demo', 'Every side of a support desk, one click away'],
    ['/app/tickets', 'Tickets'],
    ['/app/tickets/1001', 'Ticket #1001'],
    ['/app/dashboard', 'Dashboard'],
    ['/app/kb', 'Knowledge base'],
    ['/app/kb/3', 'Edit article'],
    ['/app/admin/users', 'Users'],
    ['/app/notifications', 'Notifications'],
    ['/o/acme', 'How can we help?'],
    ['/o/acme/tickets/new', 'Submit a request'],
    ['/o/acme/tickets', 'My requests'],
    ['/o/acme/tickets/1001', 'Cannot sign in'],
    ['/o/acme/kb', 'Knowledge base'],
    ['/o/acme/kb/reset-password', 'How to reset your password'],
    ['/nope', 'Page not found'],
  ])('renders %s', async (path, heading) => {
    renderAt(path)

    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
  })

  it.each([
    ['/', '/demo'],
    ['/app', '/app/tickets'],
    ['/app/admin', '/app/admin/organization'],
  ])('redirects %s to %s', async (from, to) => {
    const router = renderAt(from)

    await waitFor(() => expect(router.state.location.pathname).toBe(to))
  })

  it('wraps staff pages in the app shell', async () => {
    renderAt('/app/tickets')

    const nav = await screen.findByRole('navigation', { name: 'Main' })
    for (const name of ['Tickets', 'Dashboard', 'Knowledge base', 'Admin']) {
      expect(nav).toContainElement(screen.getByRole('link', { name }))
    }
    expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument()
  })

  it('brands the portal shell with the organization from the URL', () => {
    renderAt('/o/acme-demo/kb')

    expect(screen.getByRole('link', { name: 'Acme Demo' })).toHaveAttribute('href', '/o/acme-demo')
  })

  it('opens the navigation drawer on small screens', async () => {
    renderAt('/app/tickets')

    await userEvent.click(await screen.findByRole('button', { name: 'Open navigation' }))

    expect(screen.getByRole('dialog', { name: 'Navigation' })).toBeInTheDocument()
  })

  it('switches theme from the header', async () => {
    renderAt('/app/tickets')

    await userEvent.click(await screen.findByRole('button', { name: 'Change theme' }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Dark' }))

    expect(window.localStorage.getItem('theme')).toBe('dark')
    document.documentElement.classList.remove('dark')
  })
})
