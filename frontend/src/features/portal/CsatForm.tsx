import { Star } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { errorText } from '@/features/auth/session'
import { cn } from '@/lib/utils'
import { useRate, type PortalTicket } from './api'

const SCORES = [1, 2, 3, 4, 5]

const starClass = (filled: boolean) =>
  cn('size-7', filled ? 'fill-amber-400 text-amber-500' : 'text-muted-foreground')

/** Satisfaction rating: only for solved or closed requests, and only once. */
export function CsatForm({ slug, ticket }: { slug: string; ticket: PortalTicket }) {
  const [score, setScore] = useState(0)
  const [comment, setComment] = useState('')
  const rate = useRate(slug, ticket.number)

  if (ticket.status !== 'solved' && ticket.status !== 'closed') return null

  if (ticket.csat_score) {
    return (
      <section className="space-y-2 rounded-xl border bg-primary/5 p-5">
        <h2 className="font-semibold">Thanks for your feedback</h2>
        <p role="img" aria-label={`You rated this ${ticket.csat_score} out of 5`} className="flex">
          {SCORES.map((value) => (
            <Star key={value} aria-hidden className={starClass(value <= ticket.csat_score!)} />
          ))}
        </p>
        {ticket.csat_comment && (
          <p className="text-sm text-muted-foreground">“{ticket.csat_comment}”</p>
        )}
      </section>
    )
  }

  return (
    <form
      className="space-y-4 rounded-xl border bg-primary/5 p-5"
      onSubmit={(event) => {
        event.preventDefault()
        if (score) rate.mutate({ score, comment: comment.trim() })
      }}
    >
      <fieldset>
        <legend className="font-semibold">How would you rate the support you got?</legend>
        <div className="mt-2 flex">
          {SCORES.map((value) => (
            <label
              key={value}
              className="cursor-pointer rounded-md p-0.5 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
            >
              <input
                type="radio"
                name="score"
                className="sr-only"
                aria-label={value === 1 ? '1 star' : `${value} stars`}
                checked={score === value}
                onChange={() => setScore(value)}
              />
              <Star aria-hidden className={starClass(value <= score)} />
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block space-y-1.5 text-sm font-medium">
        Comment (optional)
        <Textarea
          maxLength={1000}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
        />
      </label>
      {rate.isError && (
        <p role="alert" className="text-sm text-destructive">
          {errorText(rate.error)}
        </p>
      )}
      <Button type="submit" disabled={!score || rate.isPending}>
        Send rating
      </Button>
    </form>
  )
}
