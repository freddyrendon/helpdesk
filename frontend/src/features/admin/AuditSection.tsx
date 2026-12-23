import { format } from 'date-fns'
import { ScrollText } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useDebounced } from '@/lib/useDebounced'
import { cn } from '@/lib/utils'
import { EVENT_ACTIONS, useAuditEvents, useUsers, type AuditEvent } from './api'
import { label } from './format'
import { Loaded, NativeSelect, Pager, PickerStatus, SectionHeader } from './ui'

function describe({ action, data }: AuditEvent) {
  const text = (value: unknown) => (value == null ? 'none' : label(String(value)))
  if (action === 'sla_breached') {
    return `${data.kind === 'first_response' ? 'First response' : 'Resolution'} breached`
  }
  if (action === 'created') return `${text(data.channel)} · ${text(data.priority)} priority`
  if (action === 'commented') return 'Public reply'
  if (action === 'noted') return 'Internal note'
  if ('rule_name' in data) return `Rule “${data.rule_name}”`
  if ('tags' in data) return (data.tags as string[]).join(', ')
  if ('score' in data) return `Rated ${data.score} of 5`
  // Assignee, team and category changes carry names beside the ids.
  if ('from_name' in data) return `${data.from_name ?? 'none'} → ${data.to_name ?? 'none'}`
  if ('from' in data) return `${text(data.from)} → ${text(data.to)}`
  return ''
}

export function AuditSection() {
  const [params, setParams] = useSearchParams()
  const action = params.get('action') ?? ''
  const actor = params.get('actor_id') ?? ''
  const number = (params.get('ticket_number') ?? '').replace(/\D/g, '')
  const page = Number(params.get('page')) || 1
  const events = useAuditEvents({
    action,
    actor_id: actor,
    ticket_number: useDebounced(number),
    page,
  })
  const users = useUsers()
  const filtered = Boolean(action || actor || number)

  /** A new filter starts from the first page. */
  const set = (name: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    if (name !== 'page') next.delete('page')
    setParams(next, { replace: true, flushSync: true })
  }

  return (
    <>
      <SectionHeader
        title="Audit log"
        description="What happened on tickets. Settings changes are not recorded."
      />
      <div className="flex flex-wrap gap-3">
        <NativeSelect
          aria-label="Action"
          value={action}
          onChange={(e) => set('action', e.target.value)}
        >
          <option value="">All actions</option>
          {EVENT_ACTIONS.map((each) => (
            <option key={each} value={each}>
              {label(each)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Person"
          value={actor}
          onChange={(e) => set('actor_id', e.target.value)}
        >
          <option value="">Anyone</option>
          {users.data?.users.map((user) => (
            <option key={user.id} value={user.id}>
              {user.name}
            </option>
          ))}
        </NativeSelect>
        <Input
          aria-label="Ticket number"
          placeholder="Ticket number"
          inputMode="numeric"
          className="w-36"
          value={number}
          onChange={(e) => set('ticket_number', e.target.value.replace(/\D/g, ''))}
        />
      </div>
      <PickerStatus lists={[['People', users]]} />

      <Loaded query={events}>
        {({ events: rows, meta }) =>
          rows.length === 0 ? (
            <EmptyState
              icon={ScrollText}
              title={filtered ? 'No events match' : 'Nothing has happened yet'}
              action={
                filtered ? (
                  <Button variant="outline" onClick={() => setParams({}, { replace: true })}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div
              aria-busy={events.isPlaceholderData}
              className={cn('space-y-3', events.isPlaceholderData && 'opacity-60')}
            >
              <div className="rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>When</TableHead>
                      <TableHead>Who</TableHead>
                      <TableHead>Action</TableHead>
                      <TableHead>Ticket</TableHead>
                      <TableHead>Details</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((event) => (
                      <TableRow key={event.id}>
                        <TableCell className="text-muted-foreground">
                          {format(new Date(event.created_at), 'MMM d, HH:mm')}
                        </TableCell>
                        <TableCell>{event.actor?.name ?? 'System'}</TableCell>
                        <TableCell>{label(event.action)}</TableCell>
                        <TableCell className="max-w-xs whitespace-normal">
                          <Link
                            to={`/app/tickets/${event.ticket.number}`}
                            className="underline-offset-4 hover:underline"
                          >
                            #{event.ticket.number} {event.ticket.subject}
                          </Link>
                        </TableCell>
                        <TableCell className="whitespace-normal">{describe(event)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Pager
                page={meta.page}
                pages={meta.pages}
                onPage={(next) => set('page', String(next))}
              />
            </div>
          )
        }
      </Loaded>
    </>
  )
}
