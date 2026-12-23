import { useMutation } from '@tanstack/react-query'
import { Sparkles, X } from 'lucide-react'
import { MarkdownView } from '@/components/MarkdownView'
import { Button } from '@/components/ui/button'
import { useConfig } from '@/features/auth/session'
import { api, ApiError } from '@/lib/api'

function aiError(error: unknown) {
  if (error instanceof ApiError && error.status === 429) {
    return 'The AI limit is used up for now. Try again later.'
  }
  return 'The AI assistant is unavailable right now.'
}

/** Summaries and reply drafts, when the server has AI turned on. */
export function AiActions({
  number,
  onSuggestion,
}: {
  number: number
  onSuggestion: (body: string) => void
}) {
  const config = useConfig()
  const summary = useMutation({
    mutationFn: () => api<{ summary: string }>(`/tickets/${number}/ai/summary`, { method: 'POST' }),
    onMutate: () => {
      if (suggest.isError) suggest.reset()
    },
  })
  const suggest = useMutation({
    mutationFn: () => api<{ body: string }>(`/tickets/${number}/ai/suggest_reply`, { method: 'POST' }),
    onMutate: () => {
      if (summary.isError) summary.reset()
    },
    onSuccess: ({ body }) => onSuggestion(body),
  })
  if (!config.data?.ai_enabled) return null

  const error = summary.error ?? suggest.error

  return (
    <>
      <div className="ml-auto flex gap-1">
        <Button variant="outline" size="sm" disabled={summary.isPending} onClick={() => summary.mutate()}>
          <Sparkles aria-hidden />
          {summary.isPending ? 'Summarizing…' : 'Summarize'}
        </Button>
        <Button variant="outline" size="sm" disabled={suggest.isPending} onClick={() => suggest.mutate()}>
          <Sparkles aria-hidden />
          {suggest.isPending ? 'Drafting…' : 'Suggest reply'}
        </Button>
      </div>
      <div aria-live="polite" className="w-full empty:hidden">
        {error && <p className="text-sm text-destructive">{aiError(error)}</p>}
        {summary.data && (
          <section aria-label="AI summary" className="relative rounded-lg border bg-background p-3 pr-9 text-sm">
            <MarkdownView>{summary.data.summary}</MarkdownView>
            <Button
              variant="ghost"
              size="icon-xs"
              className="absolute top-2 right-2"
              aria-label="Dismiss summary"
              onClick={() => summary.reset()}
            >
              <X aria-hidden />
            </Button>
          </section>
        )}
      </div>
    </>
  )
}
