import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useEffect } from 'react'
import type { RouteObject } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { AppShell } from '@/components/AppShell'
import { RoleSwitcher } from '@/components/RoleSwitcher'
import { RootLayout } from '@/components/RootLayout'
import { ApiError } from '@/lib/api'
import { meFor } from '@/test/fixtures'
import { renderApp } from '@/test/render'
import { server } from '@/test/server'
import { RequireStaff } from './guards'
import { errorText } from './session'
import { useMe } from './useMe'

describe('switching role without leaving the page', () => {
  it('remounts the page with the new identity', async () => {
    const mounted = vi.fn()
    function Probe() {
      const { me } = useMe()
      useEffect(() => mounted(), [])
      return <p data-testid="role">{me?.user.role}</p>
    }
    const routes: RouteObject[] = [
      {
        element: <RootLayout />,
        children: [
          {
            path: '/app',
            element: (
              <RequireStaff>
                <AppShell roleSwitcher={<RoleSwitcher />} />
              </RequireStaff>
            ),
            children: [{ path: 'tickets', element: <Probe /> }],
          },
        ],
      },
    ]
    server.use(
      http.get('*/api/v1/me', () => HttpResponse.json(meFor('admin'))),
      http.post('*/api/v1/demo/switch', () => HttpResponse.json(meFor('agent'))),
    )
    const { router } = renderApp('/app/tickets', routes)
    expect(await screen.findByTestId('role')).toHaveTextContent('admin')

    await userEvent.click(screen.getByRole('button', { name: /switch role/i }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Dana Kim/ }))

    expect(await screen.findByRole('button', { name: /switch role \(Dana Kim/i })).toBeInTheDocument()
    expect(screen.getByTestId('role')).toHaveTextContent('agent')
    expect(mounted).toHaveBeenCalledTimes(2)
    expect(router.state.location.pathname).toBe('/app/tickets')
  })
})

describe('errorText', () => {
  it('shows validation messages', () => {
    expect(errorText(new ApiError(422, { errors: ['Name is required', 'Email is taken'] }))).toBe(
      'Name is required, Email is taken',
    )
  })

  it('never shows a raw error code', () => {
    expect(errorText(new ApiError(422, { error: 'invalid_csrf_token' }))).toBe(
      'This page was out of date. Reload and try again.',
    )
    expect(errorText(new ApiError(422, { error: 'some_new_code' }))).toBe(
      'Something went wrong. Please try again.',
    )
  })
})
