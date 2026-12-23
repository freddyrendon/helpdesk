/** TanStack Query key factories. Feature tasks add theirs here. */
export const keys = {
  me: () => ['me'] as const,
  config: () => ['config'] as const,
  /** Prefix of every ticket list and detail, for broad invalidation. */
  allTickets: () => ['tickets'] as const,
  tickets: (filters: object = {}) => ['tickets', 'list', filters] as const,
  ticket: (number: number) => ['tickets', 'detail', number] as const,
  /** Under `ticket(number)`, so invalidating that refreshes these too. */
  ticketMessages: (number: number) => ['tickets', 'detail', number, 'messages'] as const,
  ticketEvents: (number: number) => ['tickets', 'detail', number, 'events'] as const,
  /** Prefix of every list page. */
  ticketLists: () => ['tickets', 'list'] as const,
  ticketCounts: () => ['tickets', 'count'] as const,
  ticketCount: (filters: object) => ['tickets', 'count', filters] as const,
  savedViews: () => ['saved_views'] as const,
  notifications: () => ['notifications'] as const,
  analytics: (params: object) => ['analytics', params] as const,
  /** Prefix of an organization's portal and help center queries. */
  portal: (slug: string) => ['portal', slug] as const,
  /** Prefix of the staff knowledge base queries. */
  kb: () => ['kb'] as const,
  kbArticles: (filters: object = {}) => ['kb', 'articles', filters] as const,
  kbArticle: (id: string) => ['kb', 'article', id] as const,
  kbCategories: () => ['kb', 'categories'] as const,
  // Settings lists. Ticket screens read some of these too, under the same keys.
  organization: () => ['organization'] as const,
  users: () => ['users'] as const,
  teams: () => ['teams'] as const,
  categories: () => ['categories'] as const,
  tags: () => ['tags'] as const,
  cannedResponses: () => ['canned_responses'] as const,
  slaPolicies: () => ['sla_policies'] as const,
  automationRules: () => ['automation_rules'] as const,
  auditEvents: (filters: object = {}) => ['audit_events', filters] as const,
  /** Prefix of every outbox page. */
  allOutboundEmails: () => ['outbound_emails'] as const,
  outboundEmails: (page: number) => ['outbound_emails', page] as const,
}
