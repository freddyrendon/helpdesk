import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { routes } from './router'

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <TooltipProvider>
      <RouterProvider router={router} />
    </TooltipProvider>,
  )
  return router
}

describe('router', () => {
  it.each([
    ['/login', 'Log in'],
    ['/signup', 'Sign up'],
    ['/demo', 'Demo'],
    ['/app/tickets', 'Tickets'],
    ['/app/tickets/1001', 'Ticket #1001'],
    ['/app/dashboard', 'Dashboard'],
    ['/app/kb', 'Knowledge base'],
    ['/app/kb/3', 'Article'],
    ['/app/admin/users', 'Admin: users'],
    ['/app/notifications', 'Notifications'],
    ['/o/acme', 'Help center'],
    ['/o/acme/tickets/new', 'New ticket'],
    ['/o/acme/tickets/1001', 'Ticket #1001'],
    ['/o/acme/kb', 'Knowledge base'],
    ['/o/acme/kb/reset-password', 'Article'],
    ['/nope', 'Page not found'],
  ])('renders %s', (path, heading) => {
    renderAt(path)

    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
  })

  it.each([
    ['/', '/demo'],
    ['/app', '/app/tickets'],
    ['/app/admin', '/app/admin/organization'],
  ])('redirects %s to %s', (from, to) => {
    const router = renderAt(from)

    expect(router.state.location.pathname).toBe(to)
  })

  it('wraps staff pages in the app shell', () => {
    renderAt('/app/tickets')

    const nav = screen.getByRole('navigation', { name: 'Main' })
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

    await userEvent.click(screen.getByRole('button', { name: 'Open navigation' }))

    expect(screen.getByRole('dialog', { name: 'Navigation' })).toBeInTheDocument()
  })

  it('switches theme from the header', async () => {
    renderAt('/app/tickets')

    await userEvent.click(screen.getByRole('button', { name: 'Change theme' }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Dark' }))

    expect(window.localStorage.getItem('theme')).toBe('dark')
    document.documentElement.classList.remove('dark')
  })
})
