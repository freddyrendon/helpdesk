import { formatDistanceToNow } from 'date-fns'
import { Inbox } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { useMyTickets } from './api'
import { Loading, LoadError, Page } from './states'
import { StatusPill } from './StatusPill'

const VIEWS = [
  { id: 'all', label: 'All', status: '' },
  { id: 'open', label: 'Open', status: 'new,open,pending,on_hold' },
  { id: 'solved', label: 'Solved', status: 'solved,closed' },
]

export function MyTickets() {
  const { slug = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const view = VIEWS.find((v) => v.id === params.get('view')) ?? VIEWS[0]
  const page = Math.max(1, Number(params.get('page')) || 1)
  const q = params.get('q') ?? ''
  const base = `/o/${slug}/tickets`

  const query = new URLSearchParams({ page: String(page) })
  if (view.status) query.set('status', view.status)
  if (q) query.set('q', q)
  const { data, error, refetch } = useMyTickets(slug, query)

  const goTo = (next: number) =>
    setParams((current) => {
      current.set('page', String(next))
      return current
    })

  return (
    <Page>
      <title>My requests</title>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">My requests</h1>
        <Button asChild>
          <Link to={`${base}/new`}>New request</Link>
        </Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter requests" className="flex gap-1 rounded-lg bg-muted p-1">
          {VIEWS.map((item) => (
            <Link
              key={item.id}
              to={item.id === 'all' ? base : `${base}?view=${item.id}`}
              aria-current={item === view ? 'page' : undefined}
              className={cn(
                'rounded-md px-3 py-1 text-sm text-muted-foreground',
                item === view && 'bg-background font-medium text-foreground shadow-sm',
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        {/* Keyed so the box follows the URL (tabs, back and forward). */}
        <SearchBox
          key={q}
          initial={q}
          onSearch={(text) =>
            setParams((current) => {
              current.delete('page')
              if (text) current.set('q', text)
              else current.delete('q')
              return current
            })
          }
        />
      </div>
      {error ? (
        <LoadError error={error} retry={() => void refetch()} missing="Requests not found" />
      ) : !data ? (
        <Loading />
      ) : data.tickets.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="No requests here"
          description={
            q ? 'Nothing matches that search.' : 'When you send us a request, it shows up here.'
          }
        />
      ) : (
        <>
          <ul className="divide-y rounded-lg border">
            {data.tickets.map((ticket) => (
              <li key={ticket.number}>
                <Link
                  to={`${base}/${ticket.number}`}
                  className="flex items-center gap-3 p-4 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{ticket.subject}</span>
                    <span className="block text-sm text-muted-foreground">
                      #{ticket.number} · updated{' '}
                      {formatDistanceToNow(new Date(ticket.last_activity_at), { addSuffix: true })}
                    </span>
                  </span>
                  <StatusPill status={ticket.status} />
                </Link>
              </li>
            ))}
          </ul>
          {data.meta.pages > 1 && (
            <nav aria-label="Pages" className="flex items-center justify-center gap-3 text-sm">
              <Button variant="outline" disabled={page <= 1} onClick={() => goTo(page - 1)}>
                Previous
              </Button>
              <span>
                Page {data.meta.page} of {data.meta.pages}
              </span>
              <Button
                variant="outline"
                disabled={page >= data.meta.pages}
                onClick={() => goTo(page + 1)}
              >
                Next
              </Button>
            </nav>
          )}
        </>
      )}
    </Page>
  )
}

function SearchBox({ initial, onSearch }: { initial: string; onSearch: (text: string) => void }) {
  const [text, setText] = useState(initial)

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault()
        onSearch(text.trim())
      }}
    >
      <Input
        type="search"
        aria-label="Search my requests"
        placeholder="Search my requests…"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
    </form>
  )
}
