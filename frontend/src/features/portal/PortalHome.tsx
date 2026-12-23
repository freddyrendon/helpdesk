import { BookOpen, Inbox, PenLine } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { usePortalHome } from '@/features/kb/api'
import { SearchForm } from '@/features/kb/SearchForm'
import { Loading, LoadError, Page } from './states'

const CARD =
  'flex gap-3 rounded-xl border bg-card p-5 transition-colors outline-none hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50'

export function PortalHome() {
  const { slug = '' } = useParams()
  const { data, error, refetch } = usePortalHome(slug)
  const base = `/o/${slug}`

  if (error) {
    return (
      <LoadError error={error} retry={() => void refetch()} missing="Help center not found" />
    )
  }

  return (
    <>
      <title>{data ? `${data.organization.name} help center` : 'Help center'}</title>
      <section className="border-b bg-primary/10 px-4 py-14">
        <div className="mx-auto max-w-2xl space-y-5 text-center">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">How can we help?</h1>
          <SearchForm slug={slug} />
        </div>
      </section>
      <Page>
        <section aria-labelledby="topics" className="space-y-3">
          <h2 id="topics" className="text-lg font-semibold">
            Browse by topic
          </h2>
          {!data ? (
            <Loading />
          ) : data.categories.length === 0 ? (
            <EmptyState icon={BookOpen} title="No articles yet" />
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.categories.map((category) => (
                <li key={category.id} className="flex">
                  <Link to={`${base}/kb?category=${category.slug}`} className={`${CARD} w-full`}>
                    <BookOpen aria-hidden className="size-5 shrink-0 text-primary" />
                    <span className="space-y-1">
                      <span className="block font-medium">{category.name}</span>
                      {category.description && (
                        <span className="block text-sm text-muted-foreground">
                          {category.description}
                        </span>
                      )}
                      <span className="block text-xs text-muted-foreground">
                        {category.article_count}{' '}
                        {category.article_count === 1 ? 'article' : 'articles'}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-label="Your requests" className="grid gap-4 sm:grid-cols-2">
          <Link to={`${base}/tickets/new`} className={CARD}>
            <PenLine aria-hidden className="size-5 shrink-0 text-primary" />
            <span>
              <span className="block font-medium">Submit a request</span>
              <span className="block text-sm text-muted-foreground">
                Tell us what is wrong and we will get back to you.
              </span>
            </span>
          </Link>
          <Link to={`${base}/tickets`} className={CARD}>
            <Inbox aria-hidden className="size-5 shrink-0 text-primary" />
            <span>
              <span className="block font-medium">My requests</span>
              <span className="block text-sm text-muted-foreground">
                Follow replies and check progress.
              </span>
            </span>
          </Link>
        </section>
      </Page>
    </>
  )
}
