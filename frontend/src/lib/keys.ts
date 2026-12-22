/** TanStack Query key factories. Feature tasks add theirs here. */
export const keys = {
  me: () => ['me'] as const,
  config: () => ['config'] as const,
  /** Prefix of every ticket list and detail, for broad invalidation. */
  allTickets: () => ['tickets'] as const,
  tickets: (filters: object = {}) => ['tickets', 'list', filters] as const,
  ticket: (number: number) => ['tickets', 'detail', number] as const,
}
