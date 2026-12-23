import { Link } from 'react-router'
import { PriorityBadge } from '@/components/PriorityBadge'
import { SlaBadge } from '@/components/SlaBadge'
import { StatusBadge } from '@/components/StatusBadge'
import { Checkbox } from '@/components/ui/checkbox'
import { UserAvatar } from '@/components/UserAvatar'
import { ago } from '@/lib/format'
import { useMediaQuery } from '@/lib/media'
import { useNow } from '@/lib/now'
import type { Ticket } from '@/lib/types'
import { cn } from '@/lib/utils'
import { ticketLinkId } from './ticketLinkId'

interface TicketTableProps {
  tickets: Ticket[]
  /** The ticket the keyboard is on. */
  cursor: number | undefined
  selected: ReadonlySet<number>
  onCursor: (number: number) => void
  onSelect: (numbers: number[], on: boolean) => void
}

function Assignee({ ticket }: { ticket: Ticket }) {
  if (!ticket.assignee) return <span className="text-muted-foreground">Unassigned</span>

  return (
    <span className="flex items-center gap-1.5">
      <UserAvatar
        name={ticket.assignee.name}
        color={ticket.assignee.avatar_color}
        className="size-5 text-[10px]"
      />
      <span className="truncate">{ticket.assignee.name}</span>
    </span>
  )
}

function Updated({ at }: { at: string }) {
  const now = useNow()
  return (
    <time dateTime={at} title={new Date(at).toLocaleString()} className="text-muted-foreground">
      {ago(at, now)}
    </time>
  )
}

export function TicketTable(props: TicketTableProps) {
  const { tickets, cursor, selected, onCursor, onSelect } = props
  const narrow = useMediaQuery('(max-width: 767px)')
  const count = tickets.filter((ticket) => selected.has(ticket.number)).length
  const all = count === tickets.length ? true : count > 0 ? 'indeterminate' : false

  const checkbox = (ticket: Ticket) => (
    <Checkbox
      aria-label={`Select ticket #${ticket.number}`}
      checked={selected.has(ticket.number)}
      onCheckedChange={(on) => onSelect([ticket.number], on === true)}
    />
  )
  const selectAll = (
    <Checkbox
      aria-label="Select all tickets"
      checked={all}
      onCheckedChange={() =>
        onSelect(
          tickets.map((ticket) => ticket.number),
          all !== true,
        )
      }
    />
  )
  const link = (ticket: Ticket) => (
    <Link
      id={ticketLinkId(ticket.number)}
      to={`/app/tickets/${ticket.number}`}
      state={{ fromQueue: true }}
      onFocus={() => onCursor(ticket.number)}
      className="rounded-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
    >
      {ticket.subject}
    </Link>
  )

  if (narrow) {
    return (
      <div className="space-y-2">
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          {selectAll} Select all
        </label>
        <ul aria-label="Tickets" className="space-y-2">
          {tickets.map((ticket) => (
            <li
              key={ticket.number}
              className={cn(
                'flex gap-3 rounded-lg border p-3 text-sm',
                selected.has(ticket.number) && 'border-primary bg-accent',
              )}
            >
              <span className="pt-0.5">{checkbox(ticket)}</span>
              <div className="min-w-0 flex-1 space-y-2">
                <div>
                  <span className="mr-2 text-muted-foreground tabular-nums">#{ticket.number}</span>
                  {link(ticket)}
                  <p className="truncate text-muted-foreground">{ticket.requester.name}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={ticket.status} />
                  <PriorityBadge priority={ticket.priority} />
                  <SlaBadge ticket={ticket} />
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <Assignee ticket={ticket} />
                  <Updated at={ticket.updated_at} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    )
  }

  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="w-9 px-3 py-2">
              {selectAll}
            </th>
            {['#', 'Subject', 'Status', 'Priority', 'Assignee', 'SLA', 'Updated'].map((heading) => (
              <th key={heading} scope="col" className="px-2 py-2 font-medium">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tickets.map((ticket) => (
            <tr
              key={ticket.number}
              data-active={ticket.number === cursor || undefined}
              data-state={selected.has(ticket.number) ? 'selected' : undefined}
              className="border-b last:border-0 hover:bg-muted/50 data-active:bg-accent data-active:shadow-[inset_2px_0_0_var(--primary)] data-[state=selected]:bg-accent"
            >
              <td className="px-3 py-1.5">{checkbox(ticket)}</td>
              <td className="px-2 py-1.5 text-muted-foreground tabular-nums">#{ticket.number}</td>
              <td className="w-full max-w-0 px-2 py-1.5">
                <div className="flex items-baseline gap-2 whitespace-nowrap">
                  <span className="truncate">{link(ticket)}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {ticket.requester.name}
                  </span>
                </div>
              </td>
              <td className="px-2 py-1.5 whitespace-nowrap">
                <StatusBadge status={ticket.status} />
              </td>
              <td className="px-2 py-1.5 whitespace-nowrap">
                <PriorityBadge priority={ticket.priority} />
              </td>
              <td className="max-w-40 px-2 py-1.5 whitespace-nowrap">
                <Assignee ticket={ticket} />
              </td>
              <td className="px-2 py-1.5 whitespace-nowrap">
                <SlaBadge ticket={ticket} />
              </td>
              <td className="px-2 py-1.5 whitespace-nowrap">
                <Updated at={ticket.updated_at} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
