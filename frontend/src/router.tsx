import { Navigate, type RouteObject } from 'react-router'
import { AppShell } from '@/components/AppShell'
import { Placeholder } from '@/components/Placeholder'
import { PortalShell } from '@/components/PortalShell'
import { RoleSwitcher } from '@/components/RoleSwitcher'
import { RootLayout } from '@/components/RootLayout'
import { RouteErrorPage } from '@/components/RouteErrorPage'
import { adminRoutes } from '@/features/admin/adminRoutes'
import { RequireStaff } from '@/features/auth/guards'
import { LoginPage } from '@/features/auth/LoginPage'
import { passwordRoutes } from '@/features/auth/passwordRoutes'
import { SignupPage } from '@/features/auth/SignupPage'
import { DemoPage } from '@/features/demo/DemoPage'
import { kbAdminRoutes } from '@/features/kb/adminRoutes'
import { portalRoutes } from '@/features/portal/routes'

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
          { path: 'tickets', element: <Placeholder title="Tickets" /> },
          { path: 'tickets/:number', element: <Placeholder title="Ticket #:number" /> },
          { path: 'dashboard', element: <Placeholder title="Dashboard" /> },
          ...kbAdminRoutes,
          ...adminRoutes,
          { path: 'notifications', element: <Placeholder title="Notifications" /> },
        ],
      },
      { path: '/o/:slug', element: <PortalShell />, children: portalRoutes },
      { path: '*', element: <Placeholder title="Page not found" /> },
    ],
  },
]
