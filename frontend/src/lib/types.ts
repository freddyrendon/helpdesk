/** TypeScript mirrors of the API's JSON shapes. Feature tasks extend this file. */

export type Role = 'customer' | 'agent' | 'lead' | 'admin'

export interface User {
  id: number
  name: string
  email: string
  role: Role
  active: boolean
  avatar_color: string | null
  title: string | null
}

export interface Organization {
  id: number
  name: string
  slug: string
  brand_color: string | null
  time_zone: string
  /** A visitor's private demo copy, where the persona can be switched. */
  sandbox: boolean
}

/** Booleans derived server-side from the role matrix. */
export interface Abilities {
  manage_settings: boolean
  view_settings: boolean
  publish_kb: boolean
  view_org_analytics: boolean
  bulk_assign_any: boolean
  manage_shared_views: boolean
}

/** As listed by `GET /api/v1/directory/users`; `title` is for leads and admins only. */
export interface DirectoryUser {
  id: number
  name: string
  email: string
  role: Role
  avatar_color: string | null
  active: boolean
  /** What to type after `@` to mention them. */
  handle: string
  title?: string | null
}

export interface DirectoryUsers {
  users: DirectoryUser[]
  meta: { page: number; pages: number; count: number }
}

/** `GET /api/v1/me` */
export interface Me {
  user: User
  organization: Organization
  abilities: Abilities
}

/** `GET /api/v1/config` */
export interface AppConfig {
  ai_enabled: boolean
  signups_enabled: boolean
  demo_enabled: boolean
}

/** Body of a non-2xx API response. */
export interface ApiErrorBody {
  error?: string
  errors?: string[]
}

export type TicketStatus = 'new' | 'open' | 'pending' | 'on_hold' | 'solved' | 'closed'
export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent'
export type TicketChannel = 'web' | 'email' | 'phone' | 'chat'
export type SlaState = 'ok' | 'due_soon' | 'breached' | 'met'

export interface Person {
  id: number
  name: string
  email?: string
  avatar_color: string | null
}

export interface Sla {
  first_response_due_at: string | null
  resolution_due_at: string | null
  state: SlaState
}

/** A ticket as staff see it in lists and `OrgChannel` messages. */
export interface Ticket {
  number: number
  subject: string
  status: TicketStatus
  priority: TicketPriority
  channel: TicketChannel
  category: { id: number; name: string; color: string } | null
  requester: Person
  assignee: Person | null
  team: { id: number; name: string } | null
  tags: string[]
  sla: Sla
  created_at: string
  updated_at: string
  last_activity_at: string | null
  csat_score: number | null
  message_count: number
}

/** `GET /api/v1/tickets` */
export interface TicketList {
  tickets: Ticket[]
  meta: { page: number; pages: number; count: number }
}

/** `POST /api/v1/tickets/bulk` */
export interface BulkChanges {
  status?: TicketStatus
  priority?: TicketPriority
  assignee_id?: number | null
  team_id?: number | null
  add_tags?: string[]
  remove_tags?: string[]
}

export interface BulkResult {
  updated: number
  failed: { number: number; error: string }[]
}

export interface SavedView {
  id: number
  name: string
  filters: Record<string, string | number | (string | number)[]>
  shared: boolean
  position: number
  icon: string | null
  user_id: number | null
}

export interface Team {
  id: number
  name: string
  description: string | null
  members: { id: number; name: string; avatar_color: string | null }[]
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

/** `OrgChannel` messages (staff only). */
export interface OrgMessage {
  type: 'ticket.created' | 'ticket.updated'
  ticket: Ticket
}

/** `GET /api/v1/tickets/:number` as staff see it; also sent on `TicketChannel`. */
export interface TicketDetail extends Ticket {
  description: string
  csat_comment: string | null
  first_responded_at: string | null
  solved_at: string | null
  closed_at: string | null
}

export interface Attachment {
  id: number
  filename: string
  byte_size: number
  content_type: string
  url: string
}

export interface Message {
  id: number
  body: string
  internal: boolean
  /** Staff only. */
  ai_generated: boolean
  created_at: string
  author: { id: number; name: string; avatar_color: string | null; staff: boolean }
  attachments: Attachment[]
}

export interface TicketEvent {
  id: number
  action: string
  data: Record<string, unknown>
  created_at: string
  actor: { id: number; name: string; avatar_color: string | null } | null
}

export interface CannedResponse {
  id: number
  title: string
  body: string
  shared: boolean
  user_id: number | null
}

export type PresenceState = 'viewing' | 'typing' | 'left'

/** `TicketChannel` messages (staff stream). */
export type TicketStreamMessage =
  | { type: 'ticket.updated'; ticket: TicketDetail; messages: Message[]; events: TicketEvent[] }
  | {
      type: 'presence'
      user: { id: number; name: string; avatar_color: string | null }
      state: PresenceState
    }

export type NotificationKind = 'assigned' | 'mentioned' | 'replied' | 'sla_breached' | 'new_ticket'

export interface Notification {
  id: number
  kind: NotificationKind
  /** `actor` is absent for system events; `excerpt` and `internal` come with messages. */
  data: {
    actor?: { id: number; name: string }
    excerpt?: string
    internal?: boolean
    sla?: 'first_response' | 'resolution'
  }
  read_at: string | null
  created_at: string
  ticket: { number: number; subject: string }
}

/** `GET /api/v1/notifications`: the newest 50, unread first. */
export interface NotificationList {
  notifications: Notification[]
  meta: { unread_count: number }
}

/** `UserChannel` messages. */
export interface UserMessage {
  type: 'notification.created'
  notification: Notification
}
