import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ensureConfig } from '@/features/auth/session'
import { useMe } from '@/features/auth/useMe'
import { api, type ApiInit } from '@/lib/api'
import { keys } from '@/lib/keys'
import type { Organization, Role, User } from '@/lib/types'

export const ROLES: Role[] = ['customer', 'agent', 'lead', 'admin']
export const PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const
export const STATUSES = ['new', 'open', 'pending', 'on_hold', 'solved', 'closed'] as const
export const CHANNELS = ['web', 'email', 'phone', 'chat'] as const
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export const EVENT_ACTIONS = [
  'created',
  'status_changed',
  'priority_changed',
  'assigned',
  'team_changed',
  'tagged',
  'untagged',
  'category_changed',
  'commented',
  'noted',
  'sla_breached',
  'automation_applied',
  'csat_submitted',
] as const

export type Priority = (typeof PRIORITIES)[number]
export type Weekday = (typeof WEEKDAYS)[number]
/** Opening and closing time as `HH:MM`, or null for a closed day. */
export type BusinessHours = Record<Weekday, [string, string] | null>

export type OrganizationSettings = Organization & { business_hours: BusinessHours }

/** A user as the settings screens receive them. */
export type AdminUser = User & {
  handle: string
  /** Sent to leads and admins: invited, no password set yet. */
  invitation_pending?: boolean
}

export interface Team {
  id: number
  name: string
  description: string | null
  members: { id: number; name: string; avatar_color: string | null }[]
}

export interface SlaPolicy {
  id: number
  priority: Priority
  first_response_minutes: number
  resolution_minutes: number
}

export interface Category {
  id: number
  name: string
  color: string
  position: number
}

export interface Tag {
  id: number
  name: string
}

export interface CannedResponse {
  id: number
  title: string
  body: string
  shared: boolean
  user_id: number | null
}

export type Trigger = 'ticket_created' | 'ticket_updated'
export type ConditionField =
  | 'category_id'
  | 'priority'
  | 'channel'
  | 'subject'
  | 'description'
  | 'requester_email'
export type Operator = 'eq' | 'neq' | 'contains' | 'in'
export type ActionType = 'set_priority' | 'set_team' | 'set_assignee' | 'add_tag' | 'set_status'

export interface Condition {
  field: ConditionField
  operator: Operator
  value: string | number | (string | number)[]
}

export interface Action {
  type: ActionType
  value: string | number
}

export interface AutomationRule {
  id: number
  name: string
  active: boolean
  trigger: Trigger
  conditions: Condition[]
  actions: Action[]
  position: number
}

export interface AuditEvent {
  id: number
  action: (typeof EVENT_ACTIONS)[number]
  data: Record<string, unknown>
  created_at: string
  /** Null for the system: automations and SLA checks. */
  actor: { id: number; name: string } | null
  ticket: { number: number; subject: string }
}

export interface OutboundEmail {
  id: number
  to: string
  subject: string
  html_body: string | null
  text_body: string | null
  mailer_action: string | null
  created_at: string
}

export interface PageMeta {
  page: number
  pages: number
  count: number
}

export const useCanManage = () => useMe().can('manage_settings')

const list = <T>(queryKey: readonly unknown[], path: string) => ({
  queryKey,
  queryFn: () => api<T>(path),
})

export const useOrganization = () =>
  useQuery(list<{ organization: OrganizationSettings }>(keys.organization(), '/organization'))
export const useUsers = () => useQuery(list<{ users: AdminUser[] }>(keys.users(), '/users'))
export const useTeams = () => useQuery(list<{ teams: Team[] }>(keys.teams(), '/teams'))
export const useSlaPolicies = () =>
  useQuery(list<{ sla_policies: SlaPolicy[] }>(keys.slaPolicies(), '/sla_policies'))
export const useCategories = () =>
  useQuery(list<{ categories: Category[] }>(keys.categories(), '/categories'))
export const useTags = () => useQuery(list<{ tags: Tag[] }>(keys.tags(), '/tags'))
export const useCannedResponses = () =>
  useQuery(
    list<{ canned_responses: CannedResponse[] }>(keys.cannedResponses(), '/canned_responses'),
  )
export const useAutomationRules = () =>
  useQuery(
    list<{ automation_rules: AutomationRule[] }>(keys.automationRules(), '/automation_rules'),
  )

export interface AuditFilters {
  action: string
  actor_id: string
  ticket_number: string
  page: number
}

export function useAuditEvents({ page, ...filters }: AuditFilters) {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(filters)) if (value) params.set(name, value)
  if (page > 1) params.set('page', String(page))
  const query = params.size ? `?${params}` : ''

  return useQuery({
    ...list<{ events: AuditEvent[]; meta: PageMeta }>(
      keys.auditEvents({ ...filters, page }),
      `/audit_events${query}`,
    ),
    placeholderData: keepPreviousData,
  })
}

export const useOutboundEmails = (page: number) =>
  useQuery({
    ...list<{ outbound_emails: OutboundEmail[]; meta: PageMeta }>(
      keys.outboundEmails(page),
      `/outbound_emails${page > 1 ? `?page=${page}` : ''}`,
    ),
    placeholderData: keepPreviousData,
    // Mail is queued, so it can arrive a moment after the action that sent it.
    refetchOnMount: 'always',
  })

export interface Write {
  method: 'POST' | 'PATCH' | 'DELETE'
  path: string
  json?: ApiInit['json']
}

/** Any settings write. Everything named in `invalidates` is fetched again. */
export function useWrite<T = unknown>(...invalidates: (readonly unknown[])[]) {
  const client = useQueryClient()

  return useMutation({
    mutationFn: async ({ path, ...init }: Write) => {
      await ensureConfig(client)
      return api<T>(path, init)
    },
    // Also after a refusal: the list may be what was out of date.
    onSettled: () =>
      Promise.all(invalidates.map((queryKey) => client.invalidateQueries({ queryKey }))),
  })
}
