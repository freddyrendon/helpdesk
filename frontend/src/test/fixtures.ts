import type { AnalyticsReport } from '@/features/analytics/api'
import type {
  DirectoryUser,
  DirectoryUsers,
  Me,
  Message,
  Notification,
  Role,
  Ticket,
  TicketDetail,
} from '@/lib/types'

export const PERSONA_NAMES: Record<Role, string> = {
  admin: 'Alex Morgan',
  lead: 'Priya Shah',
  agent: 'Dana Kim',
  customer: 'Maria Lopez',
}

const IDS: Record<Role, number> = { admin: 1, lead: 2, agent: 3, customer: 4 }

export function meFor(role: Role, { sandbox = true } = {}): Me {
  const manager = role === 'admin' || role === 'lead'
  return {
    user: {
      id: IDS[role],
      name: PERSONA_NAMES[role],
      email: `${role}@acme.test`,
      role,
      active: true,
      avatar_color: '#2563eb',
      title: null,
    },
    organization: {
      id: 9,
      name: 'Acme Cloud',
      slug: 'acme-cloud',
      brand_color: null,
      time_zone: 'America/Chicago',
      sandbox,
    },
    abilities: {
      manage_settings: role === 'admin',
      view_settings: manager,
      publish_kb: manager,
      view_org_analytics: manager,
      bulk_assign_any: manager,
      manage_shared_views: manager,
    },
  }
}

export function ticketFor(number: number, overrides: Partial<Ticket> = {}): Ticket {
  return {
    number,
    subject: `Ticket subject ${number}`,
    status: 'open',
    priority: 'normal',
    channel: 'web',
    category: null,
    requester: { id: 4, name: 'Maria Lopez', email: 'customer@acme.test', avatar_color: null },
    assignee: null,
    team: null,
    tags: [],
    sla: { first_response_due_at: null, resolution_due_at: null, state: 'ok' },
    created_at: '2026-12-20T12:00:00Z',
    updated_at: '2026-12-21T12:00:00Z',
    last_activity_at: '2026-12-21T12:00:00Z',
    csat_score: null,
    message_count: 1,
    ...overrides,
  }
}

export function ticketDetailFor(number: number, overrides: Partial<TicketDetail> = {}): TicketDetail {
  return {
    ...ticketFor(number),
    description: 'It does not work.',
    csat_comment: null,
    first_responded_at: null,
    solved_at: null,
    closed_at: null,
    ...overrides,
  }
}

export function messageFor(id: number, body: string, overrides: Partial<Message> = {}): Message {
  return {
    id,
    body,
    internal: false,
    ai_generated: false,
    created_at: '2026-12-21T12:00:00Z',
    author: { id: 3, name: 'Dana Kim', avatar_color: null, staff: true },
    attachments: [],
    ...overrides,
  }
}

export function directoryUser(id: number, name: string, overrides: Partial<DirectoryUser> = {}): DirectoryUser {
  const handle = name.split(' ')[0].toLowerCase()
  return {
    id,
    name,
    email: `${handle}+sb0a1b2c@acme.test`,
    role: 'agent',
    avatar_color: null,
    active: true,
    handle,
    ...overrides,
  }
}

export const directoryFor = (users: DirectoryUser[]): DirectoryUsers => ({
  users,
  meta: { page: 1, pages: 1, count: users.length },
})

export function notificationFor(id: number, overrides: Partial<Notification> = {}): Notification {
  return {
    id,
    kind: 'assigned',
    data: { actor: { id: 2, name: 'Priya Shah' } },
    read_at: null,
    created_at: '2026-12-21T12:00:00Z',
    ticket: { number: 1000 + id, subject: `Ticket subject ${1000 + id}` },
    ...overrides,
  }
}

/** `GET /api/v1/analytics` with nothing in it, as AnalyticsReport renders it. */
export function analyticsReport(overrides: Partial<AnalyticsReport> = {}): AnalyticsReport {
  return {
    summary: {
      created: 0,
      solved: 0,
      backlog: 0,
      median_first_response_minutes: null,
      median_resolution_minutes: null,
      sla_attainment_pct: null,
      csat_avg: null,
      csat_responses: 0,
    },
    series: { daily: [{ date: '2026-12-21', created: 0, solved: 0 }] },
    backlog_by_status: (['new', 'open', 'pending', 'on_hold'] as const).map((status) => ({
      status,
      count: 0,
    })),
    by_agent: [],
    heatmap: [],
    by_category: [],
    ...overrides,
  }
}
