import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, type RouteObject } from 'react-router'
import { useMe } from '@/features/auth/useMe'
import { Loading, Page } from '@/features/portal/states'

/* eslint-disable react-refresh/only-export-components -- a route table, not a component module */

const AdminLayout = lazy(() => import('./AdminLayout').then((m) => ({ default: m.AdminLayout })))

/** Agents have no settings at all: they go to the queue, and never load the code. */
function ViewSettings({ children }: { children: ReactNode }) {
  const { can } = useMe()
  return can('view_settings') ? children : <Navigate to="/app/tickets" replace />
}

/** Children of `/app`. */
export const adminRoutes: RouteObject[] = [
  { path: 'admin', element: <Navigate to="organization" replace /> },
  {
    path: 'admin/:section',
    element: (
      <ViewSettings>
        <Suspense
          fallback={
            <Page>
              <Loading />
            </Page>
          }
        >
          <AdminLayout />
        </Suspense>
      </ViewSettings>
    ),
  },
]
