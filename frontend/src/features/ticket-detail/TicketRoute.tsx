import { lazy, Suspense } from 'react'
import { TicketSkeleton } from './TicketSkeleton'

const TicketPage = lazy(() => import('./TicketPage'))

/** The workspace is its own chunk, fetched when a ticket is first opened. */
export function TicketRoute() {
  return (
    <Suspense fallback={<TicketSkeleton />}>
      <TicketPage />
    </Suspense>
  )
}
