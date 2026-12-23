import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { errorText } from '@/features/auth/session'
import { api } from '@/lib/api'
import { cable } from '@/lib/cable'
import { keys } from '@/lib/keys'
import type { Notification, NotificationList, UserMessage } from '@/lib/types'

/** How many the API lists. */
export const LIMIT = 50

export const useNotifications = () =>
  useQuery({
    queryKey: keys.notifications(),
    queryFn: () => api<NotificationList>('/notifications'),
  })

/** Asks again, not settling for a response already on its way. */
async function refresh(client: QueryClient) {
  const queryKey = keys.notifications()
  await client.cancelQueries({ queryKey })
  await client.invalidateQueries({ queryKey })
}

async function receive(client: QueryClient, notification: Notification) {
  const queryKey = keys.notifications()
  // A response already on its way may not include this one: drop it and ask again.
  const busy = client.isFetching({ queryKey }) > 0 || !client.getQueryData(queryKey)
  await client.cancelQueries({ queryKey })
  client.setQueryData<NotificationList>(queryKey, (data) => {
    if (!data || data.notifications.some((each) => each.id === notification.id)) return data
    return {
      notifications: [notification, ...data.notifications].slice(0, LIMIT),
      meta: { unread_count: data.meta.unread_count + (notification.read_at ? 0 : 1) },
    }
  })
  if (busy) await client.invalidateQueries({ queryKey })
}

/** Keeps the cached inbox current, and reports each notification as it arrives. */
export function useLiveNotifications(onArrival: (notification: Notification) => void) {
  const client = useQueryClient()
  const latest = useRef(onArrival)
  useEffect(() => {
    latest.current = onArrival
  })

  useEffect(() => {
    const connection = cable.join<UserMessage>(
      'UserChannel',
      {},
      (message) => {
        if (message.type !== 'notification.created') return
        void receive(client, message.notification)
        latest.current(message.notification)
      },
      // Also after a reconnect: whatever was sent while not subscribed is lost.
      { onConnected: () => void refresh(client) },
    )
    return connection.unsubscribe
  }, [client])
}

export type ReadTarget = { ids: number[] } | { all: true }

const READ_KEY = ['notifications', 'read']

/** Marks as read at once; puts back what it changed if the API says no. */
export function useMarkRead() {
  const client = useQueryClient()
  const queryKey = keys.notifications()

  return useMutation({
    mutationKey: READ_KEY,
    mutationFn: (target: ReadTarget) =>
      api<{ unread_count: number }>('/notifications/read', { method: 'POST', json: target }),
    onMutate: async (target) => {
      await client.cancelQueries({ queryKey })
      const data = client.getQueryData<NotificationList>(queryKey)
      if (!data) return
      const ids = new Set(
        data.notifications
          .filter((each) => !each.read_at && ('all' in target || target.ids.includes(each.id)))
          .map((each) => each.id),
      )
      // "All" also covers unread ones beyond the listed 50.
      const count = 'all' in target ? data.meta.unread_count : ids.size
      const readAt = new Date().toISOString()
      client.setQueryData<NotificationList>(queryKey, {
        notifications: data.notifications.map((each) =>
          ids.has(each.id) ? { ...each, read_at: readAt } : each,
        ),
        meta: { unread_count: Math.max(0, data.meta.unread_count - count) },
      })
      return { ids, count }
    },
    onError: (error, _target, undo) => {
      toast.error(errorText(error))
      if (!undo) return
      // Only this change is reverted, so anything that arrived meanwhile stays.
      client.setQueryData<NotificationList>(
        queryKey,
        (data) =>
          data && {
            notifications: data.notifications.map((each) =>
              undo.ids.has(each.id) ? { ...each, read_at: null } : each,
            ),
            meta: { unread_count: data.meta.unread_count + undo.count },
          },
      )
    },
    onSettled: () => {
      // A refetch between two quick marks would briefly undo the second.
      if (client.isMutating({ mutationKey: READ_KEY }) > 1) return
      return client.invalidateQueries({ queryKey })
    },
  })
}
