import { cn } from '@/lib/utils'
import type { TicketStatus } from './api'

// Customer wording: `pending` waits on them, `on_hold` on somebody else.
const STATUSES: Record<TicketStatus, [label: string, className: string]> = {
  new: ['Received', 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200'],
  open: ['Open', 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200'],
  pending: ['Waiting on you', 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'],
  on_hold: ['On hold', 'bg-muted text-foreground'],
  solved: ['Solved', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'],
  closed: ['Closed', 'bg-muted text-muted-foreground'],
}

export function StatusPill({ status }: { status: TicketStatus }) {
  const [label, className] = STATUSES[status]
  return (
    <span className={cn('shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium', className)}>
      {label}
    </span>
  )
}
