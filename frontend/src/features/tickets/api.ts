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
import { api } from '@/lib/api'
import { cable } from '@/lib/cable'
import { keys } from '@/lib/keys'
import type {
  BulkChanges,
  BulkResult,
  Category,
  DirectoryUser,
  DirectoryUsers,
  OrgMessage,
  Person,
  SavedView,
  Tag,
  Team,
  Ticket,
  TicketList,
  TicketPriority,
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

/**
 * Active users from the staff directory, every page of them. The one place that
 * knows where people come from.
 */
export function useUsers(role: 'staff' | 'customer', enabled = true) {
  return useQuery({
    queryKey: [...keys.users(), role],
    queryFn: async () => {
      const users: DirectoryUser[] = []
      for (let page = 1, pages = 1; page <= pages; page++) {
        const data = await api<DirectoryUsers>(
          `/directory/users?role=${role}&per_page=100&page=${page}`,
        )
        users.push(...data.users)
        pages = data.meta.pages
      }
      return users
    },
    enabled,
  })
}

const byName = <T extends { name: string }>(people: T[]) =>
  [...people].sort((a, b) => a.name.localeCompare(b.name))

/** Staff to filter or assign by. */
export const useStaff = (): Pick<Person, 'id' | 'name'>[] => byName(useUsers('staff').data ?? [])

/** Customers a ticket can be opened for. */
export const useRequesters = (): Person[] => byName(useUsers('customer').data ?? [])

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
