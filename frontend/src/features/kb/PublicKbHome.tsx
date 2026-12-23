import { FileQuestion } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { Loading, LoadError, Page } from '@/features/portal/states'
import { useArticles, usePortalHome } from './api'
import { plainText } from './excerpt'
import { SearchForm } from './SearchForm'

export function PublicKbHome() {
  const { slug = '' } = useParams()
  const [params] = useSearchParams()
  const q = params.get('q') ?? ''
  const category = params.get('category')
  const home = usePortalHome(slug)
  const articles = useArticles(slug, q)

  const categoryName = home.data?.categories.find((c) => c.slug === category)?.name
  const shown = articles.data?.articles.filter((a) => !category || a.category?.slug === category)

  return (
    <Page>
      <title>Knowledge base</title>
      <h1 className="text-2xl font-semibold tracking-tight">Knowledge base</h1>
      <SearchForm key={q} slug={slug} initial={q} />
      {(q || category) && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {q ? `Results for “${q}”` : `Articles in ${categoryName ?? category}`}
          <Button asChild variant="link" size="sm">
            <Link to={`/o/${slug}/kb`}>Show all articles</Link>
          </Button>
        </p>
      )}
      {articles.isError ? (
        <LoadError
          error={articles.error}
          retry={() => void articles.refetch()}
          missing="Help center not found"
        />
      ) : !shown ? (
        <Loading />
      ) : shown.length === 0 ? (
        <EmptyState
          icon={FileQuestion}
          title="No articles found"
          description="Try other words, or send us a request and we will help."
          action={
            <Button asChild>
              <Link to={`/o/${slug}/tickets/new`}>Submit a request</Link>
            </Button>
          }
        />
      ) : (
        <ul className="divide-y rounded-lg border">
          {shown.map((article) => (
            <li key={article.slug} className="relative p-4 hover:bg-muted/50">
              <h2 className="font-medium">
                <Link
                  to={`/o/${slug}/kb/${article.slug}`}
                  className="after:absolute after:inset-0"
                >
                  {article.title}
                </Link>
              </h2>
              <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                {plainText(article.excerpt)}
              </p>
              {article.category && (
                <p className="mt-2 text-xs font-medium text-primary">{article.category.name}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Page>
  )
}
