import { ArrowLeft, Info, Loader2 } from 'lucide-react'
import { useDeferredValue, useId, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { MarkdownView } from '@/components/MarkdownView'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { errorText } from '@/features/auth/session'
import { useMe } from '@/features/auth/useMe'
import { Loading, LoadError, Page } from '@/features/portal/states'
import { ApiError } from '@/lib/api'
import { isMac, useShortcut } from '@/lib/shortcuts'
import {
  useKbCategories,
  useSaveArticle,
  useStaffArticle,
  type ArticleChanges,
  type ArticleStatus,
  type KbArticle,
} from './api'
import { StatusLabel } from './StatusLabel'
import { useUnsavedGuard } from './useUnsavedGuard'

const PUBLISH_HINT = 'Leads and admins can publish'

export function ArticleEditor() {
  const { id = 'new' } = useParams()
  const existing = id === 'new' ? undefined : id
  const article = useStaffArticle(existing)

  if (existing && !article.data) {
    return (
      <Page className="max-w-6xl">
        {article.isError ? (
          <LoadError
            error={article.error}
            retry={() => void article.refetch()}
            missing="Article not found"
            action={
              <Button asChild variant="outline">
                <Link to="/app/kb">All articles</Link>
              </Button>
            }
          />
        ) : (
          <Loading />
        )}
      </Page>
    )
  }

  // Another article starts from a clean slate.
  return <Editor key={id} article={article.data?.article} />
}

interface Draft {
  title: string
  body: string
  slug: string
  categoryId: string
}

const draftOf = (article?: KbArticle): Draft => ({
  title: article?.title ?? '',
  body: article?.body ?? '',
  slug: article?.slug ?? '',
  categoryId: article?.category ? String(article.category.id) : '',
})

function Editor({ article }: { article?: KbArticle }) {
  const { can } = useMe()
  const canPublish = can('publish_kb')
  const navigate = useNavigate()
  const id = useId()
  const categories = useKbCategories()
  const save = useSaveArticle(article && String(article.id))

  // Only what was typed is held here, so untouched fields follow the server.
  const [edits, setEdits] = useState<Partial<Draft>>({})
  const [submitted, setSubmitted] = useState(false)
  const saved = draftOf(article)
  const draft = { ...saved, ...edits }
  const changed = (field: keyof Draft) => draft[field] !== saved[field]
  const dirty = changed('title') || changed('body') || changed('slug') || changed('categoryId')
  const published = article?.status === 'published'
  const locked = published && !canPublish
  const creating = !article && save.isPending
  const titleError = submitted && !draft.title.trim() ? 'Enter a title' : undefined
  const preview = useDeferredValue(draft.body)
  const { blocker, release } = useUnsavedGuard(dirty)

  const edit = (field: keyof Draft) => (event: { target: { value: string } }) => {
    const { value } = event.target
    setEdits((current) => ({ ...current, [field]: value }))
  }

  const submit = (status?: ArticleStatus) => {
    // A second create must not follow the first before the page has moved.
    if (locked || save.isPending || (!article && save.isSuccess)) return
    if (article && !dirty && !status) return
    setSubmitted(true)
    if (!draft.title.trim()) return

    const changes: ArticleChanges = {}
    if (!article || changed('title')) changes.title = draft.title
    if (!article || changed('body')) changes.body = draft.body
    if (!article || changed('categoryId')) {
      changes.kb_category_id = draft.categoryId ? Number(draft.categoryId) : null
    }
    if (canPublish && changed('slug')) changes.slug = draft.slug
    if (status) changes.status = status
    else if (!article) changes.status = 'draft'

    const sent = edits
    save.mutate(changes, {
      onSuccess: ({ article: result }) => {
        // Whatever was typed while the request was out stays unsaved.
        setEdits((current) =>
          Object.fromEntries(
            Object.entries(current).filter(([field, value]) => sent[field as keyof Draft] !== value),
          ),
        )
        toast.success(
          status === 'published'
            ? 'Article published'
            : status === 'draft' && article
              ? 'Article unpublished'
              : result.status === 'published'
                ? 'Changes saved'
                : 'Draft saved',
        )
        if (!article) {
          release()
          void navigate(`/app/kb/${result.id}`, { replace: true })
        }
      },
    })
  }

  useShortcut('mod+s', () => submit(), { allowInInputs: true })

  const heading = locked && !dirty ? article.title : article ? 'Edit article' : 'New article'

  return (
    <Page className="max-w-6xl">
      <title>{article ? article.title : 'New article'}</title>
      <Button asChild variant="link" className="px-0">
        <Link to="/app/kb">
          <ArrowLeft aria-hidden /> All articles
        </Link>
      </Button>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight break-words">{heading}</h1>
          {article && <StatusLabel status={article.status} />}
          {dirty && <span className="text-sm text-muted-foreground">Unsaved changes</span>}
        </div>
        {!locked && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={published ? 'default' : 'outline'}
              disabled={save.isPending || (Boolean(article) && !dirty)}
              aria-keyshortcuts={isMac() ? 'Meta+S' : 'Control+S'}
              title={isMac() ? '⌘S' : 'Ctrl+S'}
              onClick={() => submit()}
            >
              {save.isPending && <Loader2 aria-hidden className="animate-spin" />}
              {published ? 'Save changes' : 'Save draft'}
            </Button>
            {published && canPublish ? (
              <Button variant="outline" disabled={save.isPending} onClick={() => submit('draft')}>
                Unpublish
              </Button>
            ) : canPublish ? (
              <Button disabled={save.isPending} onClick={() => submit('published')}>
                Publish
              </Button>
            ) : (
              <PublishUnavailable />
            )}
          </div>
        )}
      </div>

      {locked && (
        <p role="note" className="flex gap-2 rounded-lg border bg-muted/50 p-3 text-sm">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
          {dirty
            ? 'This article was published while you were editing, so your changes cannot be saved. Copy your changes and send them to a lead or admin.'
            : 'This article is published. Only leads and admins can change it.'}
        </p>
      )}
      {save.isError && !locked && (
        <p role="alert" className="text-sm text-destructive">
          {save.error instanceof ApiError && save.error.status === 403
            ? 'You do not have permission to do that.'
            : errorText(save.error)}
        </p>
      )}

      {locked && !dirty ? (
        <article className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {article.category?.name ?? 'Uncategorized'}
            {article.author && ` · Written by ${article.author.name}`}
          </p>
          <MarkdownView>{article.body}</MarkdownView>
        </article>
      ) : (
        <>
          <div className="space-y-1.5">
            <label htmlFor={`${id}-title`} className="text-sm font-medium">
              Title
            </label>
            <Input
              id={`${id}-title`}
              autoFocus={!article}
              maxLength={200}
              readOnly={locked || creating}
              aria-invalid={Boolean(titleError)}
              aria-describedby={titleError ? `${id}-title-error` : undefined}
              value={draft.title}
              onChange={edit('title')}
            />
            {titleError && (
              <p id={`${id}-title-error`} className="text-sm text-destructive">
                {titleError}
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor={`${id}-category`} className="text-sm font-medium">
                Category
              </label>
              <select
                id={`${id}-category`}
                className="h-8 w-full rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
                disabled={locked || creating}
                aria-busy={categories.isFetching}
                value={draft.categoryId}
                onChange={edit('categoryId')}
              >
                <option value="">
                  {categories.isLoading ? 'Loading categories…' : 'Uncategorized'}
                </option>
                {/* Keeps the current choice showing until the list arrives. */}
                {!categories.data && article?.category && (
                  <option value={article.category.id}>{article.category.name}</option>
                )}
                {categories.data?.categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
              {categories.isError && (
                <p role="alert" className="text-sm text-destructive">
                  Categories could not be loaded.{' '}
                  <Button variant="link" size="xs" onClick={() => void categories.refetch()}>
                    Retry
                  </Button>
                </p>
              )}
            </div>
            {canPublish && (
              <div className="space-y-1.5">
                <label htmlFor={`${id}-slug`} className="text-sm font-medium">
                  Slug
                </label>
                <Input
                  id={`${id}-slug`}
                  maxLength={100}
                  readOnly={creating}
                  placeholder="Generated from the title"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={draft.slug}
                  onChange={edit('slug')}
                />
              </div>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-1.5">
              <label htmlFor={`${id}-body`} className="text-sm font-medium">
                Body
              </label>
              <Textarea
                id={`${id}-body`}
                maxLength={100_000}
                readOnly={locked || creating}
                aria-describedby={`${id}-body-hint`}
                className="field-sizing-fixed min-h-96 flex-1 resize-y font-mono"
                value={draft.body}
                onChange={edit('body')}
              />
              <p id={`${id}-body-hint`} className="text-xs text-muted-foreground">
                Markdown is supported.
              </p>
            </div>
            <section
              aria-labelledby={`${id}-preview`}
              className="flex min-w-0 flex-col gap-1.5"
            >
              <h2 id={`${id}-preview`} className="text-sm font-medium">
                Preview
              </h2>
              <div
                tabIndex={0}
                className="max-h-[36rem] min-h-96 flex-1 overflow-y-auto rounded-lg border p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {preview.trim() ? (
                  <MarkdownView>{preview}</MarkdownView>
                ) : (
                  <p className="text-sm text-muted-foreground">Nothing to preview yet.</p>
                )}
              </div>
            </section>
          </div>
        </>
      )}

      <Dialog
        open={blocker.state === 'blocked'}
        onOpenChange={(open) => {
          if (!open) blocker.reset?.()
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Discard unsaved changes?</DialogTitle>
            <DialogDescription>What you typed since the last save will be lost.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => blocker.reset?.()}>
              Keep editing
            </Button>
            <Button variant="destructive" onClick={() => blocker.proceed?.()}>
              Discard changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  )
}

/** Focusable, unlike a `disabled` button, so the reason can be reached and read. */
function PublishUnavailable() {
  const hint = useId()

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            aria-disabled
            aria-describedby={hint}
            className="cursor-not-allowed opacity-50"
          >
            Publish
          </Button>
        </TooltipTrigger>
        <TooltipContent>{PUBLISH_HINT}</TooltipContent>
      </Tooltip>
      <span id={hint} className="sr-only">
        {PUBLISH_HINT}
      </span>
    </>
  )
}
