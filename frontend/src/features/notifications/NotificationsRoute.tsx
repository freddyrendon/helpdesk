import { lazy, Suspense } from 'react'
import { NotificationSkeleton } from './NotificationList'

const NotificationsPage = lazy(() => import('./NotificationsPage'))

/** The page is its own chunk, fetched when the route is first visited. */
export function NotificationsRoute() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl p-4">
          <NotificationSkeleton />
        </div>
      }
    >
      <NotificationsPage />
    </Suspense>
  )
}
