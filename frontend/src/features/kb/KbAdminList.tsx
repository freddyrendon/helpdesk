import { format } from 'date-fns'
import { BookOpen, Plus, Search, SearchX } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Loading, LoadError, Page } from '@/features/portal/states'
import { useDebounced } from '@/lib/useDebounced'
import { cn } from '@/lib/utils'
import { SEARCH_LIMIT, useStaffArticles, type KbArticleSummary } from './api'
import { StatusLabel } from './StatusLabel'

export function KbAdminList() {
  const [params, setParams] = useSearchParams()
  const requested = params.get('status')
  const status = requested === 'draft' || requested === 'published' ? requested : ''
  const q = params.get('q') ?? ''
  const debounced = useDebounced(q.trim())
  // Clearing the box should not wait.
  const search = q.trim() ? debounced : ''
  const articles = useStaffArticles({ status, q: search })
  const rows = articles.data?.articles
  const filtered = Boolean(status || search)

  const setFilter = (name: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    // Synchronous, so the caret stays put in a box bound to the URL.
    setParams(next, { replace: true, flushSync: true })
  }

  return (
    <Page className="max-w-5xl">
      <title>Knowledge base</title>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Knowledge base</h1>
        <Button asChild>
          <Link to="/app/kb/new">
            <Plus aria-hidden /> New article
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-56 flex-1">
          <Search
            aria-hidden
            className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search articles"
            placeholder="Search titles and text…"
            maxLength={SEARCH_LIMIT}
            className="pl-8"
            value={q}
            onChange={(event) => setFilter('q', event.target.value)}
          />
        </div>
        <select
          aria-label="Status"
          className="h-8 rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          value={status}
          onChange={(event) => setFilter('status', event.target.value)}
        >
          <option value="">All statuses</option>
          <option value="published">Published</option>
          <option value="draft">Drafts</option>
        </select>
      </div>

      {articles.isError ? (
        <LoadError
          error={articles.error}
          retry={() => void articles.refetch()}
          missing="Knowledge base not found"
        />
      ) : !rows || (articles.isPlaceholderData && rows.length === 0) ? (
        <Loading />
      ) : rows.length > 0 ? (
        <ArticleTable articles={rows} stale={articles.isPlaceholderData} />
      ) : filtered ? (
        <EmptyState
          icon={SearchX}
          title="No articles match"
          description="Try other words or another status."
          action={
            <Button variant="outline" onClick={() => setParams({}, { replace: true })}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <EmptyState
          icon={BookOpen}
          title="No articles yet"
          description="Write the first answer your customers can find on their own."
        />
      )}
    </Page>
  )
}

function ArticleTable({ articles, stale }: { articles: KbArticleSummary[]; stale: boolean }) {
  return (
    <div aria-busy={stale} className={cn('rounded-lg border', stale && 'opacity-60')}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Title</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Category</TableHead>
            <TableHead className="text-right">Helpful</TableHead>
            <TableHead className="text-right">Views</TableHead>
            <TableHead>Updated</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {articles.map((article) => (
            <TableRow key={article.id}>
              <TableCell className="max-w-sm whitespace-normal">
                <Link
                  to={`/app/kb/${article.id}`}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {article.title}
                </Link>
              </TableCell>
              <TableCell>
                <StatusLabel status={article.status} />
              </TableCell>
              <TableCell className="text-muted-foreground">
                {article.category?.name ?? 'Uncategorized'}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                <Helpfulness article={article} />
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {article.view_count.toLocaleString()}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {format(new Date(article.updated_at), 'MMM d, yyyy')}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function Helpfulness({ article }: { article: KbArticleSummary }) {
  const votes = article.helpful_count + article.not_helpful_count
  if (votes === 0) {
    return (
      <>
        <span aria-hidden>—</span>
        <span className="sr-only">No votes yet</span>
      </>
    )
  }
  return (
    <span title={`${article.helpful_count} of ${votes} found this helpful`}>
      {Math.round((article.helpful_count / votes) * 100)}%
    </span>
  )
}
