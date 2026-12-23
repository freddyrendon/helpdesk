import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import type { Message, TicketDetail, TicketEvent } from '@/lib/types'
import { ActivityTimeline } from './ActivityTimeline'
import { useEvents, useMessages } from './api'
import { MessageItem } from './MessageItem'

type Entry = { key: string; at: string } & ({ message: Message } | { event: TicketEvent })

function Failed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex items-center gap-3 rounded-lg border border-dashed p-3 text-sm">
      {what} could not be loaded
      <Button size="sm" variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  )
}

export function Thread({ ticket }: { ticket: TicketDetail }) {
  const [activity, setActivity] = useState(false)
  const messages = useMessages(ticket.number)
  const events = useEvents(ticket.number)

  const entries: Entry[] = (messages.data ?? []).map((message) => ({
    key: `m${message.id}`,
    at: message.created_at,
    message,
  }))
  if (activity) {
    events.data?.forEach((event) => entries.push({ key: `e${event.id}`, at: event.created_at, event }))
  }
  entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))

  // The ticket opens with what the requester wrote.
  const opening = {
    body: ticket.description,
    internal: false,
    ai_generated: false,
    created_at: ticket.created_at,
    author: { ...ticket.requester, staff: false },
    attachments: [],
  }

  return (
    <section aria-label="Conversation" className="space-y-3">
      <label className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
        <Checkbox checked={activity} onCheckedChange={(on) => setActivity(on === true)} />
        Show activity
      </label>
      <MessageItem message={opening} />
      {activity && events.isError && !events.data && (
        <Failed what="Activity" onRetry={() => void events.refetch()} />
      )}
      {activity && events.isLoading && (
        <Skeleton aria-label="Loading activity" className="h-4 w-1/2" />
      )}
      {activity && events.data?.length === 0 && (
        <p className="px-3 text-xs text-muted-foreground">No activity</p>
      )}
      {entries.map((entry) =>
        'message' in entry ? (
          <MessageItem key={entry.key} message={entry.message} />
        ) : (
          <ActivityTimeline key={entry.key} event={entry.event} />
        ),
      )}
      {messages.isError && !messages.data && (
        <Failed what="Replies" onRetry={() => void messages.refetch()} />
      )}
      {messages.isLoading && <Skeleton aria-label="Loading replies" className="h-20 w-full" />}
      {messages.data?.length === 0 && (
        <p className="py-2 text-center text-sm text-muted-foreground">No replies yet</p>
      )}
    </section>
  )
}
