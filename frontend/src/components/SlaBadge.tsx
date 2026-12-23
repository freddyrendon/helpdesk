import { Badge } from '@/components/ui/badge'
import { duration } from '@/lib/format'
import { useNow } from '@/lib/now'
import type { Ticket } from '@/lib/types'
import { cn } from '@/lib/utils'

const TONES = {
  ok: 'text-muted-foreground',
  met: 'border-emerald-500/30 text-emerald-700 dark:text-emerald-400',
  due_soon: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  breached: 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-400',
}

/** SlaCalculator's rule: under an hour, or under a quarter of the whole window, is left. */
const dueSoon = (left: number, window: number) => left < Math.max(3_600_000, window * 0.25)

function describe({ sla, status, created_at }: Ticket, now: number): [keyof typeof TONES, string] | null {
  if (status === 'solved' || status === 'closed') {
    if (sla.state === 'breached') return ['breached', 'Breached']
    return sla.first_response_due_at || sla.resolution_due_at ? ['met', 'Met'] : null
  }
  if (sla.state === 'met') return ['met', 'Met']

  // Lists do not say whether anyone has replied; a ticket still "new" has not been answered.
  const due =
    status === 'new'
      ? (sla.first_response_due_at ?? sla.resolution_due_at)
      : sla.resolution_due_at
  if (!due) return null

  const left = Date.parse(due) - now
  if (left < 0) return ['breached', `Overdue ${duration(left)}`]
  // A missed first response stays breached while the resolution clock still runs.
  if (sla.state === 'breached') return ['breached', 'Breached']
  const soon = dueSoon(left, Date.parse(due) - Date.parse(created_at))
  return [soon ? 'due_soon' : 'ok', `${duration(left)} left`]
}

export function SlaBadge({ ticket }: { ticket: Ticket }) {
  const now = useNow()
  const described = describe(ticket, now)
  if (!described) return <span className="text-muted-foreground">—</span>

  const [tone, text] = described
  return (
    <Badge variant="outline" className={cn('tabular-nums', TONES[tone])}>
      <span className="sr-only">SLA: </span>
      {text}
    </Badge>
  )
}
