import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { errorText } from '@/features/auth/session'
import { useMe } from '@/features/auth/useMe'
import { api, ApiError } from '@/lib/api'
import { cable } from '@/lib/cable'
import { keys } from '@/lib/keys'
import type {
  CannedResponse,
  Message,
  PresenceState,
  TicketDetail,
  TicketEvent,
  TicketList,
  TicketPriority,
  TicketStatus,
  TicketStreamMessage,
} from '@/lib/types'

export const useTicket = (number: number) =>
  useQuery({
    queryKey: keys.ticket(number),
    queryFn: () => api<{ ticket: TicketDetail }>(`/tickets/${number}`),
    select: (data) => data.ticket,
  })

export const useMessages = (number: number) =>
  useQuery({
    queryKey: keys.ticketMessages(number),
    queryFn: () => api<{ messages: Message[] }>(`/tickets/${number}/messages`),
    select: (data) => data.messages,
  })

export const useEvents = (number: number) =>
  useQuery({
    queryKey: keys.ticketEvents(number),
    queryFn: () => api<{ events: TicketEvent[] }>(`/tickets/${number}/events`),
    select: (data) => data.events,
  })

export const useRequesterTickets = (requesterId: number) =>
  useQuery({
    queryKey: keys.tickets({ requester_id: requesterId, card: true }),
    queryFn: () =>
      api<TicketList>(`/tickets?requester_id=${requesterId}&sort=created_desc&per_page=6`),
    select: (data) => data.tickets,
  })

export const useCannedResponses = (enabled: boolean) =>
  useQuery({
    queryKey: keys.cannedResponses(),
    queryFn: () => api<{ canned_responses: CannedResponse[] }>('/canned_responses'),
    select: (data) => data.canned_responses,
    enabled,
  })

export const renderCannedResponse = (id: number, ticketNumber: number) =>
  api<{ body: string }>(`/canned_responses/${id}/render`, {
    method: 'POST',
    json: { ticket_number: ticketNumber },
  })

export function useIsLeadOrAdmin() {
  const role = useMe().me?.user.role
  return role === 'lead' || role === 'admin'
}

/** Agents may change tickets that are theirs or nobody's; leads and admins any. */
export function useCanUpdate(ticket: TicketDetail) {
  const { me } = useMe()
  const lead = useIsLeadOrAdmin()
  return lead || !ticket.assignee || ticket.assignee.id === me?.user.id
}

function mergeById<T extends { id: number }>(list: T[], added: T[]) {
  const byId = new Map(list.map((each) => [each.id, each]))
  added.forEach((each) => byId.set(each.id, each))
  return [...byId.values()].sort((a, b) => a.id - b.id)
}

export interface Draft {
  body: string
  internal: boolean
  files: File[]
  status?: TicketStatus
  ai_generated?: boolean
}

function payload(number: number, { files, ...fields }: Draft): [string, Parameters<typeof api>[1]] {
  const path = `/tickets/${number}/messages`
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined && value !== false)
  // `internal` is always said out loud: a note must never turn public by omission.
  const body = { ...Object.fromEntries(entries), internal: fields.internal }
  if (!files.length) return [path, { method: 'POST', json: body }]

  const form = new FormData()
  Object.entries(body).forEach(([key, value]) => form.append(key, String(value)))
  files.forEach((file) => form.append('attachments[]', file))
  return [path, { method: 'POST', body: form }]
}

export function useSendMessage(number: number) {
  const client = useQueryClient()

  return useMutation({
    mutationFn: (draft: Draft) => api<{ message: Message }>(...payload(number, draft)),
    onSuccess: ({ message }) => {
      client.setQueryData<{ messages: Message[] }>(keys.ticketMessages(number), (data) =>
        data ? { messages: mergeById(data.messages, [message]) } : data,
      )
      // A reply can change the status, and always adds to the timeline.
      void client.invalidateQueries({ queryKey: keys.allTickets() })
    },
  })
}

export interface TicketChanges {
  status?: TicketStatus
  priority?: TicketPriority
  assignee_id?: number | null
  team_id?: number | null
  category_id?: number | null
  add_tags?: string[]
  remove_tags?: string[]
}

export interface Update {
  /** What the API is asked for. */
  changes: TicketChanges
  /** How the ticket looks once it agrees, for showing straight away. */
  apply: (ticket: TicketDetail) => Partial<TicketDetail>
}

const pick = (ticket: TicketDetail, like: Partial<TicketDetail>) =>
  Object.fromEntries(
    Object.keys(like).map((key) => [key, ticket[key as keyof TicketDetail]]),
  ) as Partial<TicketDetail>

const updateKey = (number: number) => ['update-ticket', number]

interface Rollback {
  previous: Partial<TicketDetail>
}

/** Property edits: shown at once, put back with a toast if the API says no. */
export function useUpdateTicket(number: number) {
  const client = useQueryClient()
  const queryKey = keys.ticket(number)
  const patch = (changes: Partial<TicketDetail>) =>
    client.setQueryData<{ ticket: TicketDetail }>(queryKey, (data) =>
      data ? { ticket: { ...data.ticket, ...changes } } : data,
    )

  return useMutation({
    mutationKey: updateKey(number),
    // One after another, so the server applies them in the order they were made.
    scope: { id: `ticket-${number}` },
    mutationFn: ({ changes }: Update) =>
      api<{ ticket: TicketDetail }>(`/tickets/${number}`, { method: 'PATCH', json: changes }),
    onMutate: async ({ apply }) => {
      await client.cancelQueries({ queryKey, exact: true })
      const current = client.getQueryData<{ ticket: TicketDetail }>(queryKey)?.ticket
      if (!current) return
      const next = apply(current)
      patch(next)
      return { previous: pick(current, next) } satisfies Rollback
    },
    onSuccess: ({ ticket }) => {
      // With another edit queued, this answer is already out of date.
      if (client.isMutating({ mutationKey: updateKey(number) }) === 1) {
        client.setQueryData(queryKey, { ticket })
      }
    },
    onError: (error, _, context) => {
      if (context) {
        // Edits queued behind this one, oldest first.
        const queued = client
          .getMutationCache()
          .findAll({ mutationKey: updateKey(number), status: 'pending' })
          .map((mutation) => mutation.state.context as Rollback | undefined)
          .filter((other) => other && other !== context) as Rollback[]
        for (const [key, value] of Object.entries(context.previous)) {
          // A later edit of the same field stays on screen, and takes over the
          // value to go back to, since ours was never accepted.
          const later = queued.find((other) => key in other.previous)
          if (later) Object.assign(later.previous, { [key]: value })
          else patch({ [key]: value })
        }
      }
      toast.error(
        error instanceof ApiError && error.status === 403
          ? 'You do not have permission to change this ticket.'
          : errorText(error),
      )
    },
    onSettled: () => {
      // Refetching now would undo the look of edits still queued.
      if (client.isMutating({ mutationKey: updateKey(number) }) === 1) {
        return client.invalidateQueries({ queryKey: keys.allTickets() })
      }
    },
  })
}

const TYPING_EVERY_MS = 3_000
const TYPING_LASTS_MS = 6_000

export interface Viewer {
  id: number
  name: string
  avatar_color: string | null
  typing: boolean
}

/**
 * The ticket's live stream: keeps the cache current, announces this user's
 * presence and tracks everyone else's. Returns those others and a function to
 * call on each keystroke in the composer.
 */
export function useTicketStream(number: number) {
  const client = useQueryClient()
  const { me } = useMe()
  const myId = me?.user.id
  const [viewers, setViewers] = useState<Viewer[]>([])
  const announce = useRef<(state: PresenceState) => void>(() => {})
  const typedAt = useRef(0)

  useEffect(() => {
    if (!myId) return

    const seen = new Set<number>()
    const timers = new Map<number, number>()
    const settle = (id: number) => {
      window.clearTimeout(timers.get(id))
      timers.delete(id)
    }

    const receive = (data: TicketStreamMessage) => {
      if (data.type === 'presence') {
        const { user, state } = data
        if (user.id === myId) return
        settle(user.id)
        if (state === 'left') {
          seen.delete(user.id)
          return setViewers((all) => all.filter((each) => each.id !== user.id))
        }
        // Someone who just arrived has not heard of us: answer once.
        if (!seen.has(user.id)) {
          seen.add(user.id)
          connection.perform('presence', { state: 'viewing' })
        }
        const viewer = { ...user, typing: state === 'typing' }
        setViewers((all) => [...all.filter((each) => each.id !== user.id), viewer])
        if (viewer.typing) {
          timers.set(
            user.id,
            window.setTimeout(
              () =>
                setViewers((all) =>
                  all.map((each) => (each.id === user.id ? { ...each, typing: false } : each)),
                ),
              TYPING_LASTS_MS,
            ),
          )
        }
        return
      }

      const { ticket, messages, events } = data
      // An edit of ours in flight wins until it is answered, which refetches.
      if (!client.isMutating({ mutationKey: updateKey(number) })) {
        client.setQueryData(keys.ticket(number), { ticket })
      }
      const merge = <T extends { id: number }>(key: readonly unknown[], name: string, added: T[]) => {
        const cached = client.getQueryData<Record<string, T[]>>(key)
        // Still loading: that answer may predate this change, so ask again.
        if (!cached) return void client.invalidateQueries({ queryKey: key })
        client.setQueryData(key, { [name]: mergeById(cached[name], added) })
      }
      merge(keys.ticketMessages(number), 'messages', messages)
      merge(keys.ticketEvents(number), 'events', events)
    }

    const connection = cable.join<TicketStreamMessage>('TicketChannel', { number }, receive, {
      onConnected: () => connection.perform('presence', { state: 'viewing' }),
      onReconnect: () => void client.invalidateQueries({ queryKey: keys.ticket(number) }),
    })
    announce.current = (state) => connection.perform('presence', { state })

    return () => {
      announce.current('left')
      announce.current = () => {}
      timers.forEach((timer) => window.clearTimeout(timer))
      connection.unsubscribe()
      setViewers([])
    }
  }, [client, number, myId])

  const typing = useCallback(() => {
    const now = Date.now()
    if (now - typedAt.current < TYPING_EVERY_MS) return
    typedAt.current = now
    announce.current('typing')
  }, [])

  return { viewers, typing }
}
