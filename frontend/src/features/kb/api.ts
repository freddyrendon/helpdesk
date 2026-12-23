import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ensureConfig } from '@/features/auth/session'
import { api } from '@/lib/api'
import { keys } from '@/lib/keys'
import { useDebounced } from '@/lib/useDebounced'

export interface KbCategoryCard {
  id: number
  name: string
  slug: string
  description: string | null
  position: number
  icon: string | null
  article_count: number
}

export interface PortalHomeData {
  organization: { name: string; slug: string; brand_color: string | null }
  categories: KbCategoryCard[]
}

type ArticleCategory = { name: string; slug: string } | null

export interface PublicArticleSummary {
  title: string
  slug: string
  excerpt: string
  published_at: string
  category: ArticleCategory
}

export interface PublicArticle {
  title: string
  slug: string
  body: string
  published_at: string
  updated_at: string
  view_count: number
  helpful_count: number
  not_helpful_count: number
  category: ArticleCategory
}

export interface ArticleSuggestion {
  title: string
  slug: string
}

export const portalPath = (slug: string) => `/portal/${encodeURIComponent(slug)}`

export const usePortalHome = (slug: string) =>
  useQuery({
    queryKey: [...keys.portal(slug), 'home'],
    queryFn: () => api<PortalHomeData>(portalPath(slug)),
    staleTime: 5 * 60_000,
  })

export const useArticles = (slug: string, q: string) =>
  useQuery({
    queryKey: [...keys.portal(slug), 'articles', q],
    queryFn: () =>
      api<{ articles: PublicArticleSummary[] }>(
        `${portalPath(slug)}/kb${q ? `?${new URLSearchParams({ q })}` : ''}`,
      ),
  })

export const useArticle = (slug: string, article: string) =>
  useQuery({
    queryKey: [...keys.portal(slug), 'article', article],
    queryFn: () =>
      api<{ article: PublicArticle }>(`${portalPath(slug)}/kb/${encodeURIComponent(article)}`),
    // Every fetch counts as a view.
    staleTime: Infinity,
  })

/** Articles matching what is being typed: debounced, from three characters on. */
export function useSuggestions(slug: string, text: string) {
  const q = useDebounced(text.trim())
  const query = useQuery({
    queryKey: [...keys.portal(slug), 'suggest', q],
    queryFn: () =>
      api<{ articles: ArticleSuggestion[] }>(
        `${portalPath(slug)}/kb/suggest?${new URLSearchParams({ q })}`,
      ),
    enabled: q.length >= 3,
  })
  return text.trim().length >= 3 ? (query.data?.articles ?? []) : []
}

export function useVote(slug: string, article: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (helpful: boolean) => {
      await ensureConfig(client)
      return api(`${portalPath(slug)}/kb/${encodeURIComponent(article)}/vote`, {
        method: 'POST',
        json: { helpful },
      })
    },
  })
}
