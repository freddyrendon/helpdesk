import { lazy } from 'react'
import { Navigate, type RouteObject } from 'react-router'
import { Placeholder } from '@/components/Placeholder'
import { RootLayout } from '@/components/RootLayout'
import { RouteErrorPage } from '@/components/RouteErrorPage'
import { adminRoutes } from '@/features/admin/adminRoutes'
import { AnalyticsRoute } from '@/features/analytics/AnalyticsRoute'
import { RequireStaff } from '@/features/auth/guards'
import { passwordRoutes } from '@/features/auth/passwordRoutes'
import { kbAdminRoutes } from '@/features/kb/adminRoutes'
import { portalRoutes } from '@/features/portal/routes'
import { NotificationsRoute } from '@/features/notifications/NotificationsRoute'
import { TicketRoute } from '@/features/ticket-detail/TicketRoute'
import { QueueRoute } from '@/features/tickets/QueueRoute'

/* eslint-disable react-refresh/only-export-components -- a route table, not a component module */

// Every screen is its own chunk, so a visitor downloads only the side of the help
// desk they open. RootLayout holds the Suspense boundary for these.
const DemoPage = lazy(() => import('@/features/demo/DemoPage').then((m) => ({ default: m.DemoPage })))
const LoginPage = lazy(() =>
  import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage })),
)
const SignupPage = lazy(() =>
  import('@/features/auth/SignupPage').then((m) => ({ default: m.SignupPage })),
)
const PortalShell = lazy(() =>
  import('@/components/PortalShell').then((m) => ({ default: m.PortalShell })),
)
const StaffShell = lazy(async () => {
  const [{ AppShell }, { RoleSwitcher }] = await Promise.all([
    import('@/components/AppShell'),
    import('@/components/RoleSwitcher'),
  ])
  return { default: () => <AppShell roleSwitcher={<RoleSwitcher />} /> }
})

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { path: '/', element: <Navigate to="/demo" replace /> },
      { path: '/login', element: <LoginPage /> },
      { path: '/signup', element: <SignupPage /> },
      { path: '/demo', element: <DemoPage /> },
      ...passwordRoutes,
      {
        path: '/app',
        element: (
          <RequireStaff>
            <StaffShell />
          </RequireStaff>
        ),
        children: [
          { index: true, element: <Navigate to="tickets" replace /> },
          { path: 'tickets', element: <QueueRoute /> },
          { path: 'tickets/:number', element: <TicketRoute /> },
          { path: 'analytics', element: <AnalyticsRoute /> },
          { path: 'dashboard', element: <Navigate to="/app/analytics" replace /> },
          ...kbAdminRoutes,
          ...adminRoutes,
          { path: 'notifications', element: <NotificationsRoute /> },
        ],
      },
      { path: '/o/:slug', element: <PortalShell />, children: portalRoutes },
      { path: '*', element: <Placeholder title="Page not found" /> },
    ],
  },
]
