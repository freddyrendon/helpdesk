import { Navigate, type RouteObject } from 'react-router'
import { AppShell } from '@/components/AppShell'
import { Placeholder } from '@/components/Placeholder'
import { PortalShell } from '@/components/PortalShell'

export const routes: RouteObject[] = [
  { path: '/', element: <Navigate to="/demo" replace /> },
  { path: '/login', element: <Placeholder title="Log in" /> },
  { path: '/signup', element: <Placeholder title="Sign up" /> },
  { path: '/demo', element: <Placeholder title="Demo" /> },
  {
    path: '/app',
    element: <AppShell />,
    children: [
      { index: true, element: <Navigate to="tickets" replace /> },
      { path: 'tickets', element: <Placeholder title="Tickets" /> },
      { path: 'tickets/:number', element: <Placeholder title="Ticket #:number" /> },
      { path: 'dashboard', element: <Placeholder title="Dashboard" /> },
      { path: 'kb', element: <Placeholder title="Knowledge base" /> },
      { path: 'kb/:id', element: <Placeholder title="Article" /> },
      { path: 'admin', element: <Navigate to="organization" replace /> },
      { path: 'admin/:section', element: <Placeholder title="Admin: :section" /> },
      { path: 'notifications', element: <Placeholder title="Notifications" /> },
    ],
  },
  {
    path: '/o/:slug',
    element: <PortalShell />,
    children: [
      { index: true, element: <Placeholder title="Help center" /> },
      { path: 'tickets/new', element: <Placeholder title="New ticket" /> },
      { path: 'tickets/:number', element: <Placeholder title="Ticket #:number" /> },
      { path: 'kb', element: <Placeholder title="Knowledge base" /> },
      { path: 'kb/:articleSlug', element: <Placeholder title="Article" /> },
    ],
  },
  { path: '*', element: <Placeholder title="Page not found" /> },
]
