import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { ensureConfig } from '@/features/auth/session'
import { portalPath } from '@/features/kb/api'
import { api } from '@/lib/api'
import { cable } from '@/lib/cable'
import { keys } from '@/lib/keys'

export type TicketStatus = 'new' | 'open' | 'pending' | 'on_hold' | 'solved' | 'closed'
/** Customers may not ask for `urgent`. */
export const CUSTOMER_PRIORITIES = ['low', 'normal', 'high'] as const
export type CustomerPriority = (typeof CUSTOMER_PRIORITIES)[number]

export interface Person {
  id: number
  name: string
  email?: string
  avatar_color: string | null
}

/** A ticket as its requester sees it: no team, tags or SLA. */
export interface PortalTicket {
  number: number
  subject: string
  status: TicketStatus
  priority: CustomerPriority | 'urgent'
  channel: string
  category: { id: number; name: string; color: string } | null
  requester: Person
  assignee: Person | null
  description: string
  csat_score: number | null
  csat_comment: string | null
  created_at: string
  updated_at: string
  last_activity_at: string
  message_count: number
}

export interface Attachment {
  id: number
  filename: string
  byte_size: number
  content_type: string
  url: string
}

export interface PortalMessage {
  id: number
  body: string
  internal: boolean
  created_at: string
  author: { id: number; name: string; avatar_color: string | null; staff: boolean }
  attachments: Attachment[]
}

export interface TicketThread {
  ticket: PortalTicket
  messages: PortalMessage[]
}

export interface TicketList {
  tickets: PortalTicket[]
  meta: { page: number; pages: number; count: number }
}

export interface NewTicket {
  subject: string
  description: string
  priority: CustomerPriority
  category_id?: number
}

export const useCategories = (slug: string) =>
  useQuery({
    queryKey: [...keys.portal(slug), 'categories'],
    queryFn: () => api<{ categories: { id: number; name: string }[] }>('/categories'),
  })

export const useMyTickets = (slug: string, params: URLSearchParams) =>
  useQuery({
    queryKey: [...keys.portal(slug), 'tickets', 'list', params.toString()],
    queryFn: () => api<TicketList>(`${portalPath(slug)}/tickets?${params}`),
    placeholderData: (previous) => previous,
  })

const ticketKey = (slug: string, number: number) => [
  ...keys.portal(slug),
  'tickets',
  'detail',
  number,
]

/** New messages replace those with the same id, so a reply never shows twice. */
function mergeMessages(current: PortalMessage[], incoming: PortalMessage[]) {
  const byId = new Map(current.map((message) => [message.id, message]))
  incoming.forEach((message) => byId.set(message.id, message))
  return [...byId.values()].sort(
    (a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id,
  )
}

/** The ticket and its public thread, kept current over TicketChannel. */
export function useTicket(slug: string, number: number) {
  const client = useQueryClient()

  useEffect(
    () =>
      cable.subscribe<Partial<TicketThread> & { type: string }>(
        'TicketChannel',
        { number },
        (data) => {
          if (data.type !== 'ticket.updated' || !data.ticket) return
          const { ticket, messages = [] } = data
          client.setQueryData<TicketThread>(ticketKey(slug, number), (old) =>
            old && { ticket, messages: mergeMessages(old.messages, messages) },
          )
        },
      ),
    [client, slug, number],
  )

  return useQuery({
    queryKey: ticketKey(slug, number),
    queryFn: () => api<TicketThread>(`${portalPath(slug)}/tickets/${number}`),
  })
}

export const sendMessage = (slug: string, number: number, body: string, files: File[]) => {
  const form = new FormData()
  form.set('body', body)
  files.forEach((file) => form.append('attachments[]', file))
  return api<{ message: PortalMessage }>(`${portalPath(slug)}/tickets/${number}/messages`, {
    method: 'POST',
    body: form,
  }).then(({ message }) => message)
}

export function useReply(slug: string, number: number) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ body, files }: { body: string; files: File[] }) => {
      await ensureConfig(client)
      return sendMessage(slug, number, body, files)
    },
    onSuccess: (message) => {
      const key = ticketKey(slug, number)
      const status = client.getQueryData<TicketThread>(key)?.ticket.status
      client.setQueryData<TicketThread>(key, (old) =>
        old && { ...old, messages: mergeMessages(old.messages, [message]) },
      )
      void client.invalidateQueries({ queryKey: [...keys.portal(slug), 'tickets', 'list'] })
      // A reply reopens these; the cable may not be there to say so.
      if (status === 'pending' || status === 'solved') {
        void client.invalidateQueries({ queryKey: key })
      }
    },
  })
}

export function useRate(slug: string, number: number) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (rating: { score: number; comment: string }) => {
      await ensureConfig(client)
      return api<{ ticket: PortalTicket }>(`${portalPath(slug)}/tickets/${number}/csat`, {
        method: 'POST',
        json: rating,
      })
    },
    onSuccess: ({ ticket }) => {
      client.setQueryData<TicketThread>(ticketKey(slug, number), (old) => old && { ...old, ticket })
    },
    // "Already rated" elsewhere: fetch the rating that was given.
    onError: () => client.invalidateQueries({ queryKey: ticketKey(slug, number) }),
  })
}

/**
 * Opens a request. The API takes no files there, so any chosen are sent right
 * after as the first reply; if that fails the request still exists.
 */
export function useCreateTicket(slug: string, onUploading: () => void) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ ticket, files }: { ticket: NewTicket; files: File[] }) => {
      await ensureConfig(client)
      const created = await api<{ ticket: PortalTicket }>(`${portalPath(slug)}/tickets`, {
        method: 'POST',
        json: ticket,
      })
      const { number } = created.ticket
      let uploadError: unknown
      if (files.length) {
        onUploading()
        await sendMessage(slug, number, 'Attachments', files).catch((error: unknown) => {
          uploadError = error
        })
      }
      return { number, uploadError }
    },
    onSuccess: () => client.invalidateQueries({ queryKey: [...keys.portal(slug), 'tickets'] }),
  })
}
