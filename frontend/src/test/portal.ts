import { http, HttpResponse } from 'msw'
import type { PublicArticle, PublicArticleSummary, PortalHomeData } from '@/features/kb/api'
import type { PortalMessage, PortalTicket } from '@/features/portal/api'

export const portalHome: PortalHomeData = {
  organization: { name: 'Acme Cloud', slug: 'acme-cloud', brand_color: '#0f766e' },
  categories: [
    {
      id: 1,
      name: 'Getting started',
      slug: 'getting-started',
      description: 'Set up your account',
      position: 1,
      icon: null,
      article_count: 2,
    },
  ],
}

export const articleSummary: PublicArticleSummary = {
  title: 'How to reset your password',
  slug: 'reset-password',
  excerpt: 'Use the forgot password link.',
  published_at: '2026-12-01T12:00:00Z',
  category: { name: 'Getting started', slug: 'getting-started' },
}

export const article: PublicArticle = {
  title: articleSummary.title,
  slug: articleSummary.slug,
  body: '## Steps\n\nClick **Forgot password**.\n\n<img src=x onerror=alert(1)>\n\n[bad](javascript:alert(1))',
  published_at: '2026-12-01T12:00:00Z',
  updated_at: '2026-12-02T12:00:00Z',
  view_count: 12,
  helpful_count: 3,
  not_helpful_count: 1,
  category: { name: 'Getting started', slug: 'getting-started' },
}

export function portalTicket(overrides: Partial<PortalTicket> = {}): PortalTicket {
  return {
    number: 1001,
    subject: 'Cannot sign in',
    status: 'open',
    priority: 'normal',
    channel: 'web',
    category: null,
    requester: { id: 4, name: 'Maria Lopez', email: 'customer@acme.test', avatar_color: null },
    assignee: null,
    description: 'The sign in button does nothing.',
    csat_score: null,
    csat_comment: null,
    created_at: '2026-12-20T12:00:00Z',
    updated_at: '2026-12-21T12:00:00Z',
    last_activity_at: '2026-12-21T12:00:00Z',
    message_count: 0,
    ...overrides,
  }
}

export function portalMessage(id: number, body: string, staff = true): PortalMessage {
  return {
    id,
    body,
    internal: false,
    created_at: '2026-12-21T12:00:00Z',
    author: { id: staff ? 3 : 4, name: staff ? 'Dana Kim' : 'Maria Lopez', avatar_color: null, staff },
    attachments: [],
  }
}

const base = '*/api/v1/portal/:slug'

export const portalHandlers = [
  http.get(base, () => HttpResponse.json(portalHome)),
  http.get(`${base}/kb`, () => HttpResponse.json({ articles: [articleSummary] })),
  http.get(`${base}/kb/suggest`, () => HttpResponse.json({ articles: [] })),
  http.get(`${base}/kb/:article`, () => HttpResponse.json({ article })),
  http.get(`${base}/tickets`, () =>
    HttpResponse.json({ tickets: [portalTicket()], meta: { page: 1, pages: 1, count: 1 } }),
  ),
  http.get(`${base}/tickets/:number`, () =>
    HttpResponse.json({ ticket: portalTicket(), messages: [] }),
  ),
  http.get('*/api/v1/categories', () =>
    HttpResponse.json({ categories: [{ id: 7, name: 'Billing', color: '#000000', position: 1 }] }),
  ),
]
