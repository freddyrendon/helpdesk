import { Bell, CheckCheck } from 'lucide-react'
import { useRef } from 'react'
import { useSearchParams } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { LIMIT, useMarkRead, useNotifications } from './api'
import { NotificationError, NotificationList, NotificationSkeleton } from './NotificationList'

const PAGE_SIZE = 20

/**
 * The whole inbox. The API returns the latest 50 in one go (unread first), so
 * filtering and paging happen here.
 */
export default function NotificationsPage() {
  const [params, setParams] = useSearchParams()
  const inbox = useNotifications()
  const { mutate: markRead } = useMarkRead()
  const heading = useRef<HTMLHeadingElement>(null)
  const unreadOnly = params.get('filter') === 'unread'
  const all = inbox.data?.notifications ?? []
  const shown = unreadOnly ? all.filter((each) => !each.read_at) : all
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE))
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(params.get('page'))) || 1))

  const show = (filter: string, next = 1) =>
    setParams({
      ...(filter === 'unread' && { filter }),
      ...(next > 1 && { page: String(next) }),
    })
  const filter = unreadOnly ? 'unread' : 'all'
  const turnTo = (next: number) => {
    // The button pressed is about to be disabled, which would drop focus to the body.
    if (next === 1 || next === pages) heading.current?.focus()
    show(filter, next)
  }

  return (
    <section aria-labelledby="notifications-title" className="mx-auto max-w-3xl space-y-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1
          ref={heading}
          id="notifications-title"
          tabIndex={-1}
          className="flex-1 text-xl font-semibold tracking-tight outline-none"
        >
          Notifications
        </h1>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          aria-label="Show"
          value={filter}
          // Pressing the chosen one again reports "": keep it chosen.
          onValueChange={(value) => value && show(value)}
        >
          <ToggleGroupItem value="all">All</ToggleGroupItem>
          <ToggleGroupItem value="unread">Unread</ToggleGroupItem>
        </ToggleGroup>
        <Button
          variant="outline"
          size="sm"
          disabled={!inbox.data?.meta.unread_count}
          onClick={() => {
            // About to be disabled, which would drop focus to the body.
            heading.current?.focus()
            markRead({ all: true })
          }}
        >
          <CheckCheck aria-hidden /> Mark all read
        </Button>
      </div>

      {!inbox.data ? (
        inbox.isError ? (
          <NotificationError onRetry={() => void inbox.refetch()} />
        ) : (
          <NotificationSkeleton />
        )
      ) : shown.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={unreadOnly ? 'You are all caught up' : 'No notifications yet'}
          description={
            unreadOnly
              ? 'Nothing unread.'
              : 'Assignments, replies, mentions and SLA breaches show up here.'
          }
        />
      ) : (
        <>
          <div className="overflow-hidden rounded-lg border">
            <NotificationList
              notifications={shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
              onOpen={(notification) => {
                if (!notification.read_at) markRead({ ids: [notification.id] })
              }}
            />
          </div>
          {pages > 1 && (
            <nav aria-label="Pages" className="flex items-center justify-end gap-2 text-sm">
              <span className="text-muted-foreground">
                Page {page} of {pages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page === 1}
                onClick={() => turnTo(page - 1)}
              >
                Previous page
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page === pages}
                onClick={() => turnTo(page + 1)}
              >
                Next page
              </Button>
            </nav>
          )}
          {all.length >= LIMIT && (
            <p className="text-center text-xs text-muted-foreground">
              Showing the latest {LIMIT} notifications.
            </p>
          )}
        </>
      )}
    </section>
  )
}
