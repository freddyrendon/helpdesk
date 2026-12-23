import { Navigate, type RouteObject } from 'react-router'
import { AppShell } from '@/components/AppShell'
import { Placeholder } from '@/components/Placeholder'
import { PortalShell } from '@/components/PortalShell'
import { RoleSwitcher } from '@/components/RoleSwitcher'
import { RootLayout } from '@/components/RootLayout'
import { RouteErrorPage } from '@/components/RouteErrorPage'
import { adminRoutes } from '@/features/admin/adminRoutes'
import { AnalyticsRoute } from '@/features/analytics/AnalyticsRoute'
import { RequireStaff } from '@/features/auth/guards'
import { LoginPage } from '@/features/auth/LoginPage'
import { passwordRoutes } from '@/features/auth/passwordRoutes'
import { SignupPage } from '@/features/auth/SignupPage'
import { DemoPage } from '@/features/demo/DemoPage'
import { kbAdminRoutes } from '@/features/kb/adminRoutes'
import { portalRoutes } from '@/features/portal/routes'
import { NotificationsRoute } from '@/features/notifications/NotificationsRoute'
import { TicketRoute } from '@/features/ticket-detail/TicketRoute'
import { QueueRoute } from '@/features/tickets/QueueRoute'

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
            <AppShell roleSwitcher={<RoleSwitcher />} />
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
