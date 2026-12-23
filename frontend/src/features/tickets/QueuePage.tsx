import { AlertTriangle, ArrowUp, Inbox, Keyboard, Plus, SearchX } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { useMe } from '@/features/auth/useMe'
import { registerCommand, usePaletteOpen } from '@/lib/commands'
import { useShortcut } from '@/lib/shortcuts'
import type { BulkChanges } from '@/lib/types'
import { useBulkUpdate, useLiveTickets, useSavedViews, useTickets } from './api'
import { BulkBar } from './BulkBar'
import { FilterBar } from './FilterBar'
import { filtersFromParams, filtersFromView, matchesFilters, queryString, type Filters } from './filters'
import { NewTicketDialog } from './NewTicketDialog'
import { SavedViewsSidebar, SaveViewDialog } from './SavedViewsSidebar'
import { ShortcutsDialog } from './ShortcutsDialog'
import { TicketTable } from './TicketTable'
import { TicketTableSkeleton } from './TicketTableSkeleton'
import { ticketLinkId } from './ticketLinkId'

const NONE: ReadonlySet<number> = new Set()

export default function QueuePage() {
  const { me, can } = useMe()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const views = useSavedViews()

  // The URL is the source of truth: its own filters, or the saved view it names.
  const viewParam = params.get('view')
  const viewId = Number(viewParam)
  const view = views.data?.find((each) => each.id === viewId)
  const own = filtersFromParams(params)
  const filters: Filters = Object.keys(own).length || !view ? own : filtersFromView(view)
  const page = Math.max(1, Number(params.get('page')) || 1)
  // A link to a view is only as good as the view: never stand in every ticket for it.
  const unresolved = viewParam !== null && !Object.keys(own).length && !view
  const ready = !unresolved
  const tickets = useTickets(filters, page, ready)
  // Placeholder rows from the previous list must not be acted on under a missing view.
  const rows = (ready && tickets.data?.tickets) || []
  const meta = ready ? tickets.data?.meta : undefined

  // Selection, cursor and announced tickets belong to the list being looked at.
  const listKey = queryString(filters, { page })
  const [state, setState] = useState({
    key: listKey,
    selected: NONE,
    cursor: undefined as number | undefined,
    fresh: NONE,
  })
  if (state.key !== listKey) {
    setState({ key: listKey, selected: NONE, cursor: undefined, fresh: NONE })
  }
  const { selected } = state
  // A refetch may already have brought an announced ticket into view.
  const fresh = [...state.fresh].filter((number) => !rows.some((ticket) => ticket.number === number))
  const cursor = rows.some((ticket) => ticket.number === state.cursor)
    ? state.cursor
    : rows[0]?.number
  const chosen = rows.filter((ticket) => selected.has(ticket.number))
  const others = can('bulk_assign_any')
    ? 0
    : chosen.filter((ticket) => ticket.assignee && ticket.assignee.id !== me?.user.id).length

  const [dialog, setDialog] = useState<'new' | 'save' | 'help'>()
  const close = () => setDialog(undefined)
  const paletteOpen = usePaletteOpen()
  const searchRef = useRef<HTMLInputElement>(null)

  // Kept stable for the search box's debounce, which would restart on every render.
  const latest = useRef(filters)
  useEffect(() => {
    latest.current = filters
  })
  const change = useCallback(
    (changes: Filters, options?: { replace?: boolean }) =>
      // `edit` tells the search box this navigation came from the filter controls.
      setParams(queryString({ ...latest.current, ...changes } as Filters).replace(/%2C/g, ','), {
        ...options,
        state: { edit: true },
      }),
    [setParams],
  )
  const clear = () => setParams('')
  const goToPage = useCallback(
    (next: number, options?: { replace?: boolean }) =>
      setParams((current) => {
        const updated = new URLSearchParams(current)
        updated.set('page', String(next))
        return updated
      }, options),
    [setParams],
  )

  const heading = useRef<HTMLHeadingElement>(null)
  const turnTo = (next: number) => {
    // The button pressed is about to be disabled, which would drop focus to the body.
    if (next <= 1 || next >= (meta?.pages ?? 1)) heading.current?.focus()
    goToPage(next)
  }

  // Tickets leaving the list can leave the URL past its last page.
  const lastPage = !tickets.isPlaceholderData && meta && page > meta.pages ? meta.pages : undefined
  useEffect(() => {
    if (lastPage) goToPage(lastPage, { replace: true })
  }, [lastPage, goToPage])

  useLiveTickets((ticket) => {
    if (!me || !matchesFilters(ticket, filters, me.user.id)) return
    setState((current) => ({ ...current, fresh: new Set(current.fresh).add(ticket.number) }))
  })

  const showNew = () => {
    setState((current) => ({ ...current, fresh: NONE }))
    if (page > 1) goToPage(1)
    else void tickets.refetch()
  }

  const select = (numbers: number[], on: boolean) =>
    setState((current) => {
      const next = new Set(current.selected)
      numbers.forEach((number) => (on ? next.add(number) : next.delete(number)))
      return { ...current, selected: next }
    })
  const setCursor = (number: number) => setState((current) => ({ ...current, cursor: number }))

  const bulk = useBulkUpdate((result) =>
    // Keep what failed selected, ready for another try.
    setState((current) => ({
      ...current,
      selected: new Set(result.failed.map((failure) => failure.number)),
    })),
  )
  const apply = (
    changes: BulkChanges,
    onSuccess?: () => void,
    numbers = chosen.map((ticket) => ticket.number),
  ) =>
    bulk.mutate(
      { numbers, changes },
      { onSuccess: (result) => !result.failed.length && onSuccess?.() },
    )

  const move = (step: number) => {
    if (!rows.length) return
    const index = rows.findIndex((ticket) => ticket.number === cursor)
    const next = rows[Math.min(rows.length - 1, Math.max(0, index + step))].number
    setCursor(next)
    document.getElementById(ticketLinkId(next))?.focus()
  }

  const enabled = !dialog && !paletteOpen
  // Menus and dialogs have keys of their own.
  const inOverlay = (event: KeyboardEvent) =>
    event.target instanceof Element && event.target.closest('[role="menu"], [role="dialog"]')
  const onKey = (run: () => void) => (event: KeyboardEvent) => {
    if (inOverlay(event)) return
    event.preventDefault()
    run()
  }

  useShortcut('j', onKey(() => move(1)), { enabled })
  useShortcut('k', onKey(() => move(-1)), { enabled })
  useShortcut(
    'Enter',
    (event) => {
      // A focused link or button already does its own thing on Enter.
      if (event.target instanceof Element && event.target.closest('a, button, [role]')) return
      if (cursor) void navigate(`/app/tickets/${cursor}`, { state: { fromQueue: true } })
    },
    { enabled },
  )
  useShortcut('x', onKey(() => cursor && select([cursor], !selected.has(cursor))), { enabled })
  useShortcut(
    'a',
    onKey(() => {
      if (!me || bulk.isPending) return
      if (chosen.length) {
        if (others < chosen.length) return apply({ assignee_id: me.user.id })
        return void toast.error('The selected tickets are assigned to someone else')
      }
      const ticket = rows.find((each) => each.number === cursor)
      if (!ticket) return
      if (!can('bulk_assign_any') && ticket.assignee && ticket.assignee.id !== me.user.id) {
        return void toast.error(`#${ticket.number} is assigned to ${ticket.assignee.name}`)
      }
      apply({ assignee_id: me.user.id }, undefined, [ticket.number])
    }),
    { enabled },
  )
  useShortcut('c', onKey(() => setDialog('new')), { enabled })
  useShortcut(
    '/',
    (event) => {
      if (inOverlay(event)) return
      event.preventDefault()
      searchRef.current?.focus()
    },
    { enabled },
  )
  useShortcut('?', onKey(() => setDialog('help')), { enabled })

  useEffect(
    () =>
      registerCommand({ id: 'new-ticket', label: 'New ticket', shortcut: 'C', run: () => setDialog('new') }),
    [],
  )

  const filtered = Object.keys(filters).length > 0

  const content = () => {
    if (unresolved) {
      if (views.isFetching) return <TicketTableSkeleton />
      if (views.isError) {
        return (
          <div role="alert">
            <EmptyState
              icon={AlertTriangle}
              title="This view could not be loaded"
              action={<Button onClick={() => void views.refetch()}>Try again</Button>}
            />
          </div>
        )
      }
      return (
        <EmptyState
          icon={SearchX}
          title="View not found"
          description="It may have been deleted, or it is not shared with you."
          action={
            <Button variant="outline" onClick={clear}>
              Show all tickets
            </Button>
          }
        />
      )
    }
    if (tickets.isError && !tickets.data) {
      return (
        <div role="alert">
          <EmptyState
            icon={AlertTriangle}
            title="Tickets could not be loaded"
            action={<Button onClick={() => void tickets.refetch()}>Try again</Button>}
          />
        </div>
      )
    }
    if (!tickets.data) return <TicketTableSkeleton />
    if (!rows.length) {
      return filtered || page > 1 ? (
        <EmptyState
          icon={SearchX}
          title="No tickets match"
          description="Nothing fits these filters."
          action={
            <Button variant="outline" onClick={clear}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <EmptyState
          icon={Inbox}
          title="No tickets yet"
          action={<Button onClick={() => setDialog('new')}>New ticket</Button>}
        />
      )
    }
    return (
      <TicketTable
        tickets={rows}
        cursor={cursor}
        selected={selected}
        onCursor={setCursor}
        onSelect={select}
      />
    )
  }

  return (
    <div className="flex min-h-full flex-col lg:flex-row">
      <div className="max-lg:px-4 max-lg:pt-4">
        <SavedViewsSidebar
          views={views.data ?? []}
          activeId={view && !Object.keys(own).length ? view.id : undefined}
          unfiltered={!filtered && viewParam === null}
          loading={views.isLoading}
          failed={views.isError && !views.data}
          onRetry={() => void views.refetch()}
        />
      </div>
      <section className="min-w-0 flex-1 space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1
            ref={heading}
            tabIndex={-1}
            className="flex-1 text-xl font-semibold tracking-tight outline-none"
          >
            Tickets
          </h1>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Keyboard shortcuts"
            onClick={() => setDialog('help')}
          >
            <Keyboard aria-hidden />
          </Button>
          <Button variant="outline" size="sm" disabled={!filtered} onClick={() => setDialog('save')}>
            Save view
          </Button>
          <Button size="sm" onClick={() => setDialog('new')}>
            <Plus aria-hidden />
            New ticket
          </Button>
        </div>
        <FilterBar filters={filters} onChange={change} onClear={clear} searchRef={searchRef} />
        {chosen.length > 0 && (
          <BulkBar
            selected={chosen}
            pending={bulk.isPending}
            others={others}
            onApply={apply}
            onClear={() => setState((current) => ({ ...current, selected: NONE }))}
          />
        )}
        <div aria-live="polite" className="flex justify-center empty:hidden">
          {fresh.length > 0 && (
            <Button size="sm" variant="secondary" className="rounded-full" onClick={showNew}>
              <ArrowUp aria-hidden />
              {fresh.length} new {fresh.length === 1 ? 'ticket' : 'tickets'}
            </Button>
          )}
        </div>
        {content()}
        {meta && rows.length > 0 && (
          <nav aria-label="Pagination" className="flex items-center justify-end gap-2 text-sm">
            <span className="flex-1 text-muted-foreground tabular-nums">
              {meta.count} {meta.count === 1 ? 'ticket' : 'tickets'} · page {meta.page} of {meta.pages}
            </span>
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => turnTo(page - 1)}>
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= meta.pages}
              onClick={() => turnTo(page + 1)}
            >
              Next
            </Button>
          </nav>
        )}
      </section>

      <NewTicketDialog
        open={dialog === 'new'}
        onOpenChange={close}
        onCreated={(ticket) => {
          close()
          void navigate(`/app/tickets/${ticket.number}`, { state: { fromQueue: true } })
        }}
      />
      <SaveViewDialog
        open={dialog === 'save'}
        onOpenChange={close}
        filters={filters}
        onSaved={(saved) => {
          close()
          setParams(`?view=${saved.id}`)
        }}
      />
      <ShortcutsDialog open={dialog === 'help'} onOpenChange={close} />
    </div>
  )
}
