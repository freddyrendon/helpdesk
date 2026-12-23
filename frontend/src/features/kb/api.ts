import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { ensureConfig } from '@/features/auth/session'
import { api, ApiError } from '@/lib/api'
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

// Staff authoring. Everything below talks to the signed-in staff API.

export type ArticleStatus = 'draft' | 'published'

export type KbCategory = Omit<KbCategoryCard, 'article_count'>

export interface KbArticleSummary {
  id: number
  title: string
  slug: string
  status: ArticleStatus
  excerpt: string
  published_at: string | null
  view_count: number
  helpful_count: number
  not_helpful_count: number
  created_at: string
  updated_at: string
  category: { id: number; name: string; slug: string } | null
  author: { id: number; name: string; avatar_color: string | null } | null
}

export type KbArticle = KbArticleSummary & { body: string }

/** The API reads no further than this into a search. */
export const SEARCH_LIMIT = 200

export interface ArticleFilters {
  status: ArticleStatus | ''
  q: string
}

export function useStaffArticles({ status, q }: ArticleFilters) {
  const params = new URLSearchParams()
  if (status) params.set('status', status)
  if (q) params.set('q', q.slice(0, SEARCH_LIMIT))
  const query = params.size ? `?${params}` : ''

  return useQuery({
    queryKey: keys.kbArticles({ status, q }),
    queryFn: () => api<{ articles: KbArticleSummary[] }>(`/kb_articles${query}`),
    placeholderData: keepPreviousData,
  })
}

/** `id` is undefined for an article that does not exist yet. */
export const useStaffArticle = (id: string | undefined) =>
  useQuery({
    queryKey: keys.kbArticle(id ?? 'new'),
    queryFn: () => api<{ article: KbArticle }>(`/kb_articles/${encodeURIComponent(id!)}`),
    enabled: id !== undefined,
  })

export const useKbCategories = () =>
  useQuery({
    queryKey: keys.kbCategories(),
    queryFn: () => api<{ categories: KbCategory[] }>('/kb_categories'),
    staleTime: 5 * 60_000,
  })

export interface ArticleChanges {
  title?: string
  body?: string
  status?: ArticleStatus
  slug?: string
  kb_category_id?: number | null
}

/** Creates when `id` is undefined, otherwise sends just the given changes. */
export function useSaveArticle(id: string | undefined) {
  const client = useQueryClient()

  return useMutation({
    mutationFn: async (changes: ArticleChanges) => {
      await ensureConfig(client)
      return api<{ article: KbArticle }>(id ? `/kb_articles/${id}` : '/kb_articles', {
        method: id ? 'PATCH' : 'POST',
        json: changes,
      })
    },
    onSuccess: async (data) => {
      const key = keys.kbArticle(String(data.article.id))
      // An older fetch still in flight must not undo what was just saved.
      await client.cancelQueries({ queryKey: key })
      client.setQueryData(key, data)
      void client.invalidateQueries({ queryKey: [...keys.kb(), 'articles'] })
      // The public help center may now say something else.
      void client.invalidateQueries({ queryKey: ['portal'] })
    },
    onError: (error) => {
      // Refused: the article may have been published since it was opened.
      if (id && error instanceof ApiError && error.status === 403) {
        void client.invalidateQueries({ queryKey: keys.kbArticle(id) })
      }
    },
  })
}
