import { Bell as BellIcon } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { Notification } from '@/lib/types'
import { useLiveNotifications, useMarkRead, useNotifications } from './api'
import { describe, ICONS, ticketPath } from './describe'
import { NotificationError, NotificationList, NotificationSkeleton } from './NotificationList'

const LATEST = 10
/** Kinds worth interrupting for. */
const TOASTED: Notification['kind'][] = ['assigned', 'sla_breached']

/** The header's inbox: unread count, latest notifications, and live toasts. */
export function Bell() {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const inbox = useNotifications()
  const { mutate: markRead } = useMarkRead()
  const unread = inbox.data?.meta.unread_count ?? 0

  const read = (notification: Notification) => {
    if (!notification.read_at) markRead({ ids: [notification.id] })
  }

  useLiveNotifications((notification) => {
    if (!TOASTED.includes(notification.kind)) return
    const Icon = ICONS[notification.kind]
    toast(describe(notification), {
      id: `notification-${notification.id}`,
      description: notification.ticket.subject,
      icon: <Icon aria-hidden className="size-4" />,
      action: {
        label: 'View',
        onClick: () => {
          read(notification)
          void navigate(ticketPath(notification))
        },
      },
    })
  })

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        >
          <BellIcon aria-hidden />
          {unread > 0 && (
            <span
              aria-hidden
              className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-none font-semibold text-primary-foreground"
            >
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Notifications"
        className="w-96 max-w-[calc(100vw-1rem)] gap-0 p-0"
      >
        <div className="flex items-center justify-between border-b px-3 py-2">
          <h2 className="font-medium">Notifications</h2>
          <Button
            variant="ghost"
            size="sm"
            disabled={!unread}
            onClick={(event) => {
              // About to be disabled, which would drop focus out of the popover.
              event.currentTarget.closest<HTMLElement>('[role="dialog"]')?.focus()
              markRead({ all: true })
            }}
          >
            Mark all read
          </Button>
        </div>
        <div className="max-h-[min(28rem,60vh)] overflow-y-auto">
          {inbox.data ? (
            inbox.data.notifications.length ? (
              <NotificationList
                notifications={inbox.data.notifications.slice(0, LATEST)}
                onOpen={(notification) => {
                  read(notification)
                  setOpen(false)
                }}
              />
            ) : (
              <p className="p-6 text-center text-sm text-muted-foreground">No notifications yet</p>
            )
          ) : inbox.isError ? (
            <NotificationError onRetry={() => void inbox.refetch()} />
          ) : (
            <NotificationSkeleton />
          )}
        </div>
        <div className="border-t p-1">
          <Button asChild variant="ghost" size="sm" className="w-full">
            <Link to="/app/notifications" onClick={() => setOpen(false)}>
              View all notifications
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
