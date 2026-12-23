import { Link, useLocation } from 'react-router'
import { StatusBadge } from '@/components/StatusBadge'
import { Skeleton } from '@/components/ui/skeleton'
import { UserAvatar } from '@/components/UserAvatar'
import type { TicketDetail } from '@/lib/types'
import { useRequesterTickets } from './api'

export function RequesterCard({ ticket }: { ticket: TicketDetail }) {
  const { requester } = ticket
  const { state } = useLocation()
  const tickets = useRequesterTickets(requester.id)
  const others = tickets.data?.filter((each) => each.number !== ticket.number).slice(0, 5)

  return (
    <section aria-label="Requester" className="space-y-2">
      <h2 className="text-xs font-semibold text-muted-foreground uppercase">Requester</h2>
      <div className="flex items-center gap-2">
        <UserAvatar name={requester.name} color={requester.avatar_color} />
        <div className="min-w-0 text-sm">
          <p className="truncate font-medium">{requester.name}</p>
          <p className="truncate text-muted-foreground">{requester.email}</p>
        </div>
      </div>
      <h3 className="pt-1 text-xs font-medium text-muted-foreground">Other tickets</h3>
      {tickets.isLoading && <Skeleton aria-label="Loading tickets" className="h-10 w-full" />}
      {tickets.isError && !tickets.data && (
        <p role="alert" className="text-sm text-muted-foreground">
          Could not be loaded.
        </p>
      )}
      {others?.length === 0 && <p className="text-sm text-muted-foreground">None</p>}
      <ul className="space-y-1">
        {others?.map((each) => (
          <li key={each.number}>
            {/* Replaces this page in history, so Back still leads to the queue. */}
            <Link
              to={`/app/tickets/${each.number}`}
              replace
              state={state}
              className="flex items-center gap-2 rounded-md px-1 py-1 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="text-muted-foreground tabular-nums">#{each.number}</span>
              <span className="min-w-0 flex-1 truncate">{each.subject}</span>
              <StatusBadge status={each.status} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
