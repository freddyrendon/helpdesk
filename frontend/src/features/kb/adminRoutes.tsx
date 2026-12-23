import { lazy, Suspense, type ReactNode } from 'react'
import type { RouteObject } from 'react-router'
import { Loading, Page } from '@/features/portal/states'

/* eslint-disable react-refresh/only-export-components -- a route table, not a component module */

const KbAdminList = lazy(() => import('./KbAdminList').then((m) => ({ default: m.KbAdminList })))
const ArticleEditor = lazy(() =>
  import('./ArticleEditor').then((m) => ({ default: m.ArticleEditor })),
)

const onDemand = (page: ReactNode) => (
  <Suspense
    fallback={
      <Page>
        <Loading />
      </Page>
    }
  >
    {page}
  </Suspense>
)

/** Children of `/app`. `kb/:id` is also the new article page, as `kb/new`. */
export const kbAdminRoutes: RouteObject[] = [
  { path: 'kb', element: onDemand(<KbAdminList />) },
  { path: 'kb/:id', element: onDemand(<ArticleEditor />) },
]
