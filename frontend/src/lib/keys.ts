/** TanStack Query key factories. Feature tasks add theirs here. */
export const keys = {
  me: () => ['me'] as const,
  config: () => ['config'] as const,
  /** Prefix of every ticket list and detail, for broad invalidation. */
  allTickets: () => ['tickets'] as const,
  tickets: (filters: object = {}) => ['tickets', 'list', filters] as const,
  ticket: (number: number) => ['tickets', 'detail', number] as const,
  /** Prefix of an organization's portal and help center queries. */
  portal: (slug: string) => ['portal', slug] as const,
  /** Prefix of the staff knowledge base queries. */
  kb: () => ['kb'] as const,
  kbArticles: (filters: object = {}) => ['kb', 'articles', filters] as const,
  kbArticle: (id: string) => ['kb', 'article', id] as const,
  kbCategories: () => ['kb', 'categories'] as const,
}
