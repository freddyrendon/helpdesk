import type { SavedView, Ticket, TicketPriority, TicketStatus } from '@/lib/types'

export const STATUSES: TicketStatus[] = ['new', 'open', 'pending', 'on_hold', 'solved', 'closed']
export const PRIORITIES: TicketPriority[] = ['low', 'normal', 'high', 'urgent']

/** The ticket queue's query params (TicketFilter's keys); lists are comma-separated. */
export const FILTER_KEYS = [
  'status',
  'priority',
  'assignee_id',
  'team_id',
  'category_id',
  'requester_id',
  'tag',
  'sla',
  'created_from',
  'created_to',
  'q',
  'sort',
] as const

export type FilterKey = (typeof FILTER_KEYS)[number]
export type Filters = Partial<Record<FilterKey, string>>

export const list = (value: string | undefined) => (value ? value.split(',') : [])

export function filtersFromParams(params: URLSearchParams): Filters {
  const filters: Filters = {}
  for (const key of FILTER_KEYS) {
    const value = params.get(key)
    if (value) filters[key] = value
  }
  return filters
}

export function filtersFromView(view: SavedView): Filters {
  const filters: Filters = {}
  for (const key of FILTER_KEYS) {
    const value = view.filters[key]
    const text = Array.isArray(value) ? value.join(',') : String(value ?? '')
    if (text) filters[key] = text
  }
  return filters
}

/** The shape a saved view stores. */
export function filtersForView(filters: Filters): SavedView['filters'] {
  return Object.fromEntries(
    Object.entries(filters).map(([key, value]) => [
      key,
      key === 'status' || key === 'priority' ? list(value) : value,
    ]),
  )
}

export function queryString(filters: Filters, extra: Record<string, number> = {}) {
  const params = new URLSearchParams(filters as Record<string, string>)
  for (const [key, value] of Object.entries(extra)) params.set(key, String(value))
  const text = params.toString()
  return text ? `?${text}` : ''
}

/**
 * Whether a ticket that just arrived belongs in the filtered list. Search and date
 * filters cannot be judged here, so a list using them announces nothing.
 */
export function matchesFilters(ticket: Ticket, filters: Filters, meId: number) {
  if (filters.q || filters.created_from || filters.created_to) return false

  const is = (wanted: string | undefined, id: number | undefined) =>
    !wanted || wanted === String(id ?? 'none')
  const assignee = filters.assignee_id === 'me' ? String(meId) : filters.assignee_id

  return (
    (!filters.status || list(filters.status).includes(ticket.status)) &&
    (!filters.priority || list(filters.priority).includes(ticket.priority)) &&
    is(assignee, ticket.assignee?.id) &&
    is(filters.team_id, ticket.team?.id) &&
    is(filters.category_id, ticket.category?.id) &&
    is(filters.requester_id, ticket.requester.id) &&
    (!filters.tag || ticket.tags.includes(filters.tag)) &&
    (!filters.sla || (filters.sla === 'ok' ? ['ok', 'met'] : [filters.sla]).includes(ticket.sla.state))
  )
}
