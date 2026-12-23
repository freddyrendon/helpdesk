import { http, HttpResponse } from 'msw'
import type { KbArticle, KbArticleSummary, KbCategory } from '@/features/kb/api'

export const kbCategories: KbCategory[] = [
  { id: 1, name: 'Getting started', slug: 'getting-started', description: null, position: 1, icon: null },
  { id: 2, name: 'Billing', slug: 'billing', description: null, position: 2, icon: null },
]

export function kbArticle(overrides: Partial<KbArticle> = {}): KbArticle {
  return {
    id: 3,
    title: 'How to reset your password',
    slug: 'reset-password',
    status: 'draft',
    excerpt: 'Use the forgot password link.',
    body: '## Steps\n\nClick **Forgot password**.',
    published_at: null,
    view_count: 12,
    helpful_count: 3,
    not_helpful_count: 1,
    created_at: '2026-12-01T12:00:00Z',
    updated_at: '2026-12-20T12:00:00Z',
    category: { id: 1, name: 'Getting started', slug: 'getting-started' },
    author: { id: 3, name: 'Dana Kim', avatar_color: null },
    ...overrides,
  }
}

export function kbSummary(overrides: Partial<KbArticle> = {}): KbArticleSummary {
  const summary: Partial<KbArticle> = kbArticle(overrides)
  delete summary.body
  return summary as KbArticleSummary
}

export const kbHandlers = [
  http.get('*/api/v1/kb_articles', () => HttpResponse.json({ articles: [kbSummary()] })),
  http.get('*/api/v1/kb_articles/:id', () => HttpResponse.json({ article: kbArticle() })),
  http.get('*/api/v1/kb_categories', () => HttpResponse.json({ categories: kbCategories })),
]
