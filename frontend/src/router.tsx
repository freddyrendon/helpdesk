import { Navigate, type RouteObject } from 'react-router'
import { AppShell } from '@/components/AppShell'
import { Placeholder } from '@/components/Placeholder'
import { PortalShell } from '@/components/PortalShell'
import { RoleSwitcher } from '@/components/RoleSwitcher'
import { RootLayout } from '@/components/RootLayout'
import { RouteErrorPage } from '@/components/RouteErrorPage'
import { AnalyticsRoute } from '@/features/analytics/AnalyticsRoute'
import { RequireCustomer, RequireStaff } from '@/features/auth/guards'
import { LoginPage } from '@/features/auth/LoginPage'
import { SignupPage } from '@/features/auth/SignupPage'
import { DemoPage } from '@/features/demo/DemoPage'
import { NotificationsRoute } from '@/features/notifications/NotificationsRoute'
import { TicketRoute } from '@/features/ticket-detail/TicketRoute'
import { QueueRoute } from '@/features/tickets/QueueRoute'

const customerOnly = (title: string) => (
  <RequireCustomer>
    <Placeholder title={title} />
  </RequireCustomer>
)

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { path: '/', element: <Navigate to="/demo" replace /> },
      { path: '/login', element: <LoginPage /> },
      { path: '/signup', element: <SignupPage /> },
      { path: '/demo', element: <DemoPage /> },
      {
        path: '/app',
        element: (
          <RequireStaff>
            <AppShell roleSwitcher={<RoleSwitcher />} />
          </RequireStaff>
        ),
        children: [
          { index: true, element: <Navigate to="tickets" replace /> },
          { path: 'tickets', element: <QueueRoute /> },
          { path: 'tickets/:number', element: <TicketRoute /> },
          { path: 'analytics', element: <AnalyticsRoute /> },
          { path: 'dashboard', element: <Navigate to="/app/analytics" replace /> },
          { path: 'kb', element: <Placeholder title="Knowledge base" /> },
          { path: 'kb/:id', element: <Placeholder title="Article" /> },
          { path: 'admin', element: <Navigate to="organization" replace /> },
          { path: 'admin/:section', element: <Placeholder title="Admin: :section" /> },
          { path: 'notifications', element: <NotificationsRoute /> },
        ],
      },
      {
        path: '/o/:slug',
        element: <PortalShell />,
        children: [
          { index: true, element: <Placeholder title="Help center" /> },
          { path: 'tickets/new', element: customerOnly('New ticket') },
          { path: 'tickets/:number', element: customerOnly('Ticket #:number') },
          { path: 'kb', element: <Placeholder title="Knowledge base" /> },
          { path: 'kb/:articleSlug', element: <Placeholder title="Article" /> },
        ],
      },
      { path: '*', element: <Placeholder title="Page not found" /> },
    ],
  },
]
