import { lazy, type ReactNode } from 'react'
import type { RouteObject } from 'react-router'
import { RequireCustomer } from '@/features/auth/guards'

/* eslint-disable react-refresh/only-export-components -- a route table, not a component module */

// Loaded on demand; PortalShell holds the Suspense boundary.
const PortalHome = lazy(() => import('./PortalHome').then((m) => ({ default: m.PortalHome })))
const MyTickets = lazy(() => import('./MyTickets').then((m) => ({ default: m.MyTickets })))
const NewTicketPage = lazy(() =>
  import('./NewTicketPage').then((m) => ({ default: m.NewTicketPage })),
)
const PortalTicketPage = lazy(() =>
  import('./PortalTicketPage').then((m) => ({ default: m.PortalTicketPage })),
)
const PublicKbHome = lazy(() =>
  import('@/features/kb/PublicKbHome').then((m) => ({ default: m.PublicKbHome })),
)
const PublicArticle = lazy(() =>
  import('@/features/kb/PublicArticle').then((m) => ({ default: m.PublicArticle })),
)

const customerOnly = (page: ReactNode) => <RequireCustomer>{page}</RequireCustomer>

export const portalRoutes: RouteObject[] = [
  { index: true, element: <PortalHome /> },
  { path: 'tickets', element: customerOnly(<MyTickets />) },
  { path: 'tickets/new', element: customerOnly(<NewTicketPage />) },
  { path: 'tickets/:number', element: customerOnly(<PortalTicketPage />) },
  { path: 'kb', element: <PublicKbHome /> },
  { path: 'kb/:articleSlug', element: <PublicArticle /> },
]
