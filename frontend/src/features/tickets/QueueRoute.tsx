import { lazy, Suspense } from 'react'
import { TicketTableSkeleton } from './TicketTableSkeleton'

const QueuePage = lazy(() => import('./QueuePage'))

/** The queue is its own chunk, fetched when the route is first visited. */
export function QueueRoute() {
  return (
    <Suspense
      fallback={
        <div className="p-4">
          <TicketTableSkeleton />
        </div>
      }
    >
      <QueuePage />
    </Suspense>
  )
}
