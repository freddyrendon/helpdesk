import { format } from 'date-fns'
import { ArrowLeft, ThumbsDown, ThumbsUp } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { MarkdownView } from '@/components/MarkdownView'
import { Button } from '@/components/ui/button'
import { errorText } from '@/features/auth/session'
import { Loading, LoadError, Page } from '@/features/portal/states'
import { useArticle, useVote } from './api'

export function PublicArticle() {
  const { slug = '', articleSlug = '' } = useParams()
  const { data, error, refetch } = useArticle(slug, articleSlug)
  const back = (
    <Button asChild variant="link" size="sm" className="px-0">
      <Link to={`/o/${slug}/kb`}>
        <ArrowLeft aria-hidden /> All articles
      </Link>
    </Button>
  )

  if (error) {
    return (
      <LoadError
        error={error}
        retry={() => void refetch()}
        missing="Article not found"
        action={back}
      />
    )
  }
  if (!data) {
    return (
      <Page className="max-w-3xl">
        <Loading />
      </Page>
    )
  }

  const { article } = data

  return (
    <Page className="max-w-3xl">
      <title>{article.title}</title>
      {back}
      <article className="space-y-4">
        <header className="space-y-2">
          {article.category && (
            <p className="text-sm font-medium text-primary">{article.category.name}</p>
          )}
          <h1 className="text-3xl font-semibold tracking-tight">{article.title}</h1>
          <p className="text-sm text-muted-foreground">
            Updated {format(new Date(article.updated_at), 'MMMM d, yyyy')}
          </p>
        </header>
        <MarkdownView>{article.body}</MarkdownView>
      </article>
      <Feedback key={article.slug} slug={slug} article={article.slug} />
    </Page>
  )
}

function Feedback({ slug, article }: { slug: string; article: string }) {
  const vote = useVote(slug, article)

  return (
    <div className="flex flex-wrap items-center gap-3 border-t pt-6" aria-live="polite">
      {vote.isSuccess ? (
        <p className="text-sm font-medium">Thanks for the feedback.</p>
      ) : (
        <>
          <p className="text-sm font-medium">Was this article helpful?</p>
          <Button variant="outline" disabled={vote.isPending} onClick={() => vote.mutate(true)}>
            <ThumbsUp aria-hidden /> Yes
          </Button>
          <Button variant="outline" disabled={vote.isPending} onClick={() => vote.mutate(false)}>
            <ThumbsDown aria-hidden /> No
          </Button>
          {vote.isError && (
            <p role="alert" className="text-sm text-destructive">
              {errorText(vote.error)}
            </p>
          )}
        </>
      )}
    </div>
  )
}
