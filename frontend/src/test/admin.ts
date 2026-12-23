/**
 * Mock admin API, mirroring the jbuilder views. Not part of the shared default
 * handlers: tests opt in with `server.use(...adminHandlers)`.
 */
import { http, HttpResponse } from 'msw'
import type {
  AdminUser,
  AuditEvent,
  AutomationRule,
  CannedResponse,
  Category,
  OrganizationSettings,
  OutboundEmail,
  SlaPolicy,
  Tag,
  Team,
} from '@/features/admin/api'
import type { Role } from '@/lib/types'

export const organizationSettings: OrganizationSettings = {
  id: 9,
  name: 'Acme Cloud',
  slug: 'acme-cloud',
  brand_color: '#0f766e',
  time_zone: 'America/Chicago',
  sandbox: true,
  business_hours: {
    mon: ['09:00', '17:00'],
    tue: ['09:00', '17:00'],
    wed: ['09:00', '17:00'],
    thu: ['09:00', '17:00'],
    fri: ['09:00', '17:00'],
    sat: null,
    sun: null,
  },
}

const user = (id: number, name: string, role: Role, active = true): AdminUser => ({
  id,
  handle: name.split(' ')[0].toLowerCase(),
  invitation_pending: false,
  name,
  email: `${name.split(' ')[0].toLowerCase()}@acme.test`,
  role,
  active,
  avatar_color: '#2563eb',
  title: null,
})

export const users: AdminUser[] = [
  user(1, 'Alex Morgan', 'admin'),
  user(3, 'Dana Kim', 'agent'),
  user(4, 'Maria Lopez', 'customer'),
  user(2, 'Priya Shah', 'lead'),
  user(5, 'Sam Gone', 'agent', false),
]

export const teams: Team[] = [
  {
    id: 1,
    name: 'Support',
    description: 'Front line',
    members: [{ id: 3, name: 'Dana Kim', avatar_color: '#2563eb' }],
  },
]

export const slaPolicies: SlaPolicy[] = [
  { id: 1, priority: 'urgent', first_response_minutes: 60, resolution_minutes: 240 },
  { id: 2, priority: 'high', first_response_minutes: 240, resolution_minutes: 1440 },
  { id: 3, priority: 'normal', first_response_minutes: 480, resolution_minutes: 2880 },
  { id: 4, priority: 'low', first_response_minutes: 1440, resolution_minutes: 5760 },
]

export const categories: Category[] = [
  { id: 1, name: 'General', color: '#64748b', position: 0 },
  { id: 2, name: 'Billing', color: '#16a34a', position: 1 },
]

export const tags: Tag[] = [{ id: 1, name: 'refund-request' }]

export const cannedResponses: CannedResponse[] = [
  { id: 1, title: 'Greeting', body: 'Hi {{requester.first_name}}', shared: true, user_id: null },
]

export const automationRules: AutomationRule[] = [
  {
    id: 1,
    name: 'Route billing',
    active: true,
    trigger: 'ticket_created',
    conditions: [{ field: 'category_id', operator: 'eq', value: 2 }],
    actions: [{ type: 'set_team', value: 1 }],
    position: 1,
  },
  {
    id: 2,
    name: 'Escalate outages',
    active: false,
    trigger: 'ticket_updated',
    conditions: [{ field: 'subject', operator: 'contains', value: 'outage' }],
    actions: [{ type: 'set_priority', value: 'urgent' }],
    position: 2,
  },
]

export const auditEvents: AuditEvent[] = [
  {
    id: 2,
    action: 'status_changed',
    data: { from: 'new', to: 'open' },
    created_at: '2026-12-21T12:00:00Z',
    actor: { id: 3, name: 'Dana Kim' },
    ticket: { number: 1001, subject: 'Cannot sign in' },
  },
  {
    id: 1,
    action: 'automation_applied',
    data: { rule_id: 1, rule_name: 'Route billing' },
    created_at: '2026-12-20T12:00:00Z',
    actor: null,
    ticket: { number: 1002, subject: 'Refund' },
  },
]

export const outboundEmails: OutboundEmail[] = [
  {
    id: 1,
    to: 'maria@acme.test',
    subject: '[#1001] Solved: Cannot sign in',
    html_body: '<p>Your ticket is solved.</p>',
    text_body: 'Your ticket is solved.',
    mailer_action: 'ticket_mailer#solved',
    created_at: '2026-12-21T12:00:00Z',
  },
]

const meta = (count: number) => ({ page: 1, pages: 1, count })
const list = (path: string, body: object) =>
  http.get(`*/api/v1/${path}`, () => HttpResponse.json(body))

export const adminHandlers = [
  list('organization', { organization: organizationSettings }),
  list('users', { users }),
  list('teams', { teams }),
  list('sla_policies', { sla_policies: slaPolicies }),
  list('categories', { categories }),
  list('tags', { tags }),
  list('canned_responses', { canned_responses: cannedResponses }),
  list('automation_rules', { automation_rules: automationRules }),
  list('audit_events', { events: auditEvents, meta: meta(auditEvents.length) }),
  list('outbound_emails', { outbound_emails: outboundEmails, meta: meta(outboundEmails.length) }),
]
