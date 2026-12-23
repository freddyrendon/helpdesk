import { History } from 'lucide-react'
import { ago, label } from '@/lib/format'
import { useNow } from '@/lib/now'
import type { TicketEvent } from '@/lib/types'

const text = (value: unknown) => (typeof value === 'string' ? value : '')
const list = (value: unknown) => (Array.isArray(value) ? value.join(', ') : '')

function describe({ action, data }: TicketEvent) {
  const change = (what: string) => `changed ${what} from ${label(text(data.from))} to ${label(text(data.to))}`
  const named = (what: string) =>
    data.to_name ? `set ${what} to ${text(data.to_name)}` : `removed the ${what}`

  switch (action) {
    case 'created':
      return 'created the ticket'
    case 'status_changed':
      return change('status')
    case 'priority_changed':
      return change('priority')
    case 'assigned':
      return data.to_name ? `assigned the ticket to ${text(data.to_name)}` : 'unassigned the ticket'
    case 'team_changed':
      return named('team')
    case 'category_changed':
      return named('category')
    case 'commented':
      return 'replied'
    case 'noted':
      return 'added an internal note'
    case 'tagged':
      return `added tags: ${list(data.tags)}`
    case 'untagged':
      return `removed tags: ${list(data.tags)}`
    case 'csat_submitted':
      return `rated the ticket ${String(data.score)} out of 5`
    case 'automation_applied':
      return `ran the rule “${text(data.rule_name)}”`
    default:
      return label(action).toLowerCase()
  }
}

/** One entry of the ticket's history, shown between the messages. */
export function ActivityTimeline({ event }: { event: TicketEvent }) {
  const now = useNow()
  return (
    <p className="flex items-baseline gap-2 px-3 text-xs text-muted-foreground">
      <History aria-hidden className="size-3 shrink-0 self-center" />
      <span>
        <span className="font-medium text-foreground">{event.actor?.name ?? 'System'}</span>{' '}
        {describe(event)}
      </span>
      <time dateTime={event.created_at} className="ml-auto shrink-0">
        {ago(event.created_at, now)}
      </time>
    </p>
  )
}
