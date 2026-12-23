import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { errorText } from '@/features/auth/session'
import { useMe } from '@/features/auth/useMe'
import { api } from '@/lib/api'
import { cable } from '@/lib/cable'
import { keys } from '@/lib/keys'
import type {
  BulkChanges,
  BulkResult,
  Category,
  OrgMessage,
  Person,
  SavedView,
  Tag,
  Team,
  Ticket,
  TicketList,
  TicketPriority,
  User,
} from '@/lib/types'
import { filtersFromView, queryString, type Filters } from './filters'

export function useTickets(filters: Filters, page: number, enabled: boolean) {
  return useQuery({
    queryKey: keys.tickets({ ...filters, page }),
    queryFn: () => api<TicketList>(`/tickets${queryString(filters, page > 1 ? { page } : {})}`),
    enabled,
    placeholderData: keepPreviousData,
    // A background refetch would reorder rows under the cursor.
    refetchOnWindowFocus: false,
  })
}

export const useSavedViews = () =>
  useQuery({
    queryKey: keys.savedViews(),
    queryFn: () => api<{ saved_views: SavedView[] }>('/saved_views'),
    select: (data) => data.saved_views,
  })

/** One count per sidebar entry: the smallest page of each view's list. */
export function useViewCounts(filters: Filters[]) {
  return useQueries({
    queries: filters.map((each) => ({
      queryKey: keys.ticketCount(each),
      queryFn: () => api<TicketList>(`/tickets${queryString(each, { per_page: 1 })}`),
      select: (data: TicketList) => data.meta.count,
    })),
  }).map((query) => query.data)
}

export const viewFilters = (views: SavedView[]) => views.map(filtersFromView)

export const useTeams = () =>
  useQuery({
    queryKey: keys.teams(),
    queryFn: () => api<{ teams: Team[] }>('/teams'),
    select: (data) => data.teams,
  })

export const useCategories = () =>
  useQuery({
    queryKey: keys.categories(),
    queryFn: () => api<{ categories: Category[] }>('/categories'),
    select: (data) => data.categories,
  })

export const useTags = () =>
  useQuery({
    queryKey: keys.tags(),
    queryFn: () => api<{ tags: Tag[] }>('/tags'),
    select: (data) => data.tags,
  })

/** Only leads and admins may list users. */
function useUsers() {
  const { can } = useMe()
  return useQuery({
    queryKey: keys.users(),
    queryFn: () => api<{ users: User[] }>('/users'),
    select: (data) => data.users.filter((user) => user.active),
    enabled: can('bulk_assign_any'),
  })
}

/** Staff to filter or assign by. Agents cannot list users, so they see team members. */
export function useStaff(): Pick<Person, 'id' | 'name'>[] {
  const users = useUsers()
  const teams = useTeams()
  const people = users.data
    ? users.data.filter((user) => user.role !== 'customer')
    : (teams.data ?? []).flatMap((team) => team.members)
  const unique = new Map(people.map((person) => [person.id, person]))
  return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** Customers a ticket can be opened for. Agents only learn of those who have written before. */
export function useRequesters(): Person[] {
  const { me, can } = useMe()
  const users = useUsers()
  const recent = useQuery({
    queryKey: keys.tickets({ requesters: true }),
    queryFn: () => api<TicketList>('/tickets?per_page=100&sort=created_desc'),
    enabled: Boolean(me) && !can('bulk_assign_any'),
  })
  const people: Person[] = can('bulk_assign_any')
    ? (users.data ?? []).filter((user) => user.role === 'customer')
    : (recent.data?.tickets ?? []).map((ticket) => ticket.requester)
  const unique = new Map(people.map((person) => [person.id, person]))
  return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function useBulkUpdate(onDone: (result: BulkResult) => void) {
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: { numbers: number[]; changes: BulkChanges }) =>
      api<BulkResult>('/tickets/bulk', { method: 'POST', json: input }),
    onSuccess: (result) => {
      const { updated, failed } = result
      if (failed.length) {
        toast.error(`Updated ${updated}, ${failed.length} failed`, {
          description: failed.map(({ number, error }) => `#${number}: ${error}`).join(' · '),
        })
      } else {
        toast.success(`Updated ${updated} ${updated === 1 ? 'ticket' : 'tickets'}`)
      }
      onDone(result)
      return client.invalidateQueries({ queryKey: keys.allTickets() })
    },
    onError: (error) => toast.error(errorText(error)),
  })
}

export interface NewTicket {
  subject: string
  description: string
  priority: TicketPriority
  requester_id: number
  category_id?: number
  team_id?: number
  assignee_id?: number
  tags?: string[]
}

export function useCreateTicket(onCreated: (ticket: Ticket) => void) {
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: NewTicket) =>
      api<{ ticket: Ticket }>('/tickets', { method: 'POST', json: input }),
    onSuccess: ({ ticket }) => {
      void client.invalidateQueries({ queryKey: keys.allTickets() })
      toast.success(`Created ticket #${ticket.number}`)
      onCreated(ticket)
    },
  })
}

export function useCreateView(onCreated: (view: SavedView) => void) {
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: Pick<SavedView, 'name' | 'shared' | 'filters'>) =>
      api<{ saved_view: SavedView }>('/saved_views', { method: 'POST', json: input }),
    onSuccess: async ({ saved_view }) => {
      await client.invalidateQueries({ queryKey: keys.savedViews() })
      toast.success('View saved')
      onCreated(saved_view)
    },
  })
}

const COUNT_THROTTLE_MS = 5_000

/** Patches changed tickets into every cached page in place, and reports new ones. */
export function useLiveTickets(onCreated: (ticket: Ticket) => void) {
  const client = useQueryClient()
  const latest = useRef(onCreated)
  useEffect(() => {
    latest.current = onCreated
  })

  useEffect(() => {
    // Counts cost a request per view: at most one round per window, plus a trailing one.
    let timer: number | undefined
    let stale = false
    const recount = () => {
      if (timer !== undefined) {
        stale = true
        return
      }
      void client.invalidateQueries({ queryKey: keys.ticketCounts() })
      timer = window.setTimeout(() => {
        timer = undefined
        if (!stale) return
        stale = false
        recount()
      }, COUNT_THROTTLE_MS)
    }

    const unsubscribe = cable.subscribe<OrgMessage>(
      'OrgChannel',
      {},
      ({ type, ticket }) => {
        recount()
        if (type === 'ticket.created') return latest.current(ticket)

        client.setQueriesData<TicketList>({ queryKey: keys.ticketLists() }, (data) =>
          data?.tickets.some((each) => each.number === ticket.number)
            ? {
                ...data,
                tickets: data.tickets.map((each) => (each.number === ticket.number ? ticket : each)),
              }
            : data,
        )
        void client.invalidateQueries({ queryKey: keys.ticket(ticket.number) })
      },
      () => void client.invalidateQueries({ queryKey: keys.allTickets() }),
    )

    return () => {
      window.clearTimeout(timer)
      unsubscribe()
    }
  }, [client])
}
