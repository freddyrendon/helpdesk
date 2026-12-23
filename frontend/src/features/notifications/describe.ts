import { AtSign, Inbox, MessageSquare, TriangleAlert, UserPlus, type LucideIcon } from 'lucide-react'
import type { Notification, NotificationKind } from '@/lib/types'

export const ICONS: Record<NotificationKind, LucideIcon> = {
  assigned: UserPlus,
  mentioned: AtSign,
  replied: MessageSquare,
  sla_breached: TriangleAlert,
  new_ticket: Inbox,
}

const SLA = { first_response: 'First response SLA', resolution: 'Resolution SLA' }

/** One sentence saying what happened. */
export function describe({ kind, data, ticket }: Notification) {
  const number = `#${ticket.number}`
  const actor = data.actor?.name
  switch (kind) {
    case 'assigned':
      return actor ? `${actor} assigned you ${number}` : `${number} was assigned to you`
    case 'mentioned':
      return `${actor ?? 'Someone'} mentioned you on ${number}`
    case 'replied':
      return `${actor ?? 'Someone'} ${data.internal ? 'added a note' : 'replied'} on ${number}`
    case 'sla_breached':
      return `${data.sla ? SLA[data.sla] : 'SLA'} breached on ${number}`
    case 'new_ticket':
      return `New ticket ${number} for your team`
  }
}

export const ticketPath = ({ ticket }: Notification) => `/app/tickets/${ticket.number}`
