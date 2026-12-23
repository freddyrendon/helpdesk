import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ago } from '@/lib/format'
import { useNow } from '@/lib/now'
import type { Notification } from '@/lib/types'
import { cn } from '@/lib/utils'
import { describe, ICONS, ticketPath } from './describe'

interface Props {
  notifications: Notification[]
  /** Called when an item is opened; the link does the navigating. */
  onOpen: (notification: Notification) => void
}

export function NotificationList({ notifications, onOpen }: Props) {
  const now = useNow()

  return (
    <ul className="divide-y">
      {notifications.map((notification) => {
        const Icon = ICONS[notification.kind]
        const unread = !notification.read_at
        const { excerpt } = notification.data

        return (
          <li key={notification.id}>
            <Link
              to={ticketPath(notification)}
              onClick={() => onOpen(notification)}
              className={cn(
                'flex gap-3 px-3 py-2.5 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                unread && 'bg-primary/5',
              )}
            >
              <Icon
                aria-hidden
                className={cn(
                  'mt-0.5 size-4 shrink-0 text-muted-foreground',
                  notification.kind === 'sla_breached' && 'text-destructive',
                )}
              />
              <span className="min-w-0 flex-1">
                <span className={cn('block text-sm', unread && 'font-medium')}>
                  {describe(notification)}
                </span>
                <span className="block truncate text-sm text-muted-foreground">
                  {notification.ticket.subject}
                </span>
                {excerpt && (
                  <span className="block truncate text-xs text-muted-foreground">{excerpt}</span>
                )}
                <time
                  dateTime={notification.created_at}
                  title={new Date(notification.created_at).toLocaleString()}
                  className="block text-xs text-muted-foreground"
                >
                  {ago(notification.created_at, now)}
                </time>
              </span>
              {unread && (
                <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary">
                  <span className="sr-only">Unread</span>
                </span>
              )}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

export function NotificationSkeleton() {
  return (
    <div role="status" className="space-y-3 p-3">
      <span className="sr-only">Loading notifications</span>
      {[0, 1, 2].map((row) => (
        <Skeleton key={row} className="h-12 w-full" />
      ))}
    </div>
  )
}

export function NotificationError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-2 p-6 text-sm">
      <p className="text-muted-foreground">We could not load your notifications.</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  )
}
