import { Star, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useMe } from '@/features/auth/useMe'
import { ActionMenu } from '@/features/tickets/ActionMenu'
import { useCategories, useStaff, useTags, useTeams } from '@/features/tickets/api'
import { duration, label } from '@/lib/format'
import { useNow } from '@/lib/now'
import type { TicketDetail, TicketPriority, TicketStatus } from '@/lib/types'
import { cn } from '@/lib/utils'
import { useCanUpdate, useIsLeadOrAdmin, useUpdateTicket } from './api'
import { RequesterCard } from './RequesterCard'

const STATUSES: TicketStatus[] = ['new', 'open', 'pending', 'on_hold', 'solved', 'closed']
const PRIORITIES: TicketPriority[] = ['low', 'normal', 'high', 'urgent']
const NONE = 'none'

function Field({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6rem_1fr] items-center gap-2 text-sm">
      <span className="text-muted-foreground">{name}</span>
      {children}
    </div>
  )
}

function Choice({
  name,
  value,
  options,
  disabled,
  onPick,
}: {
  name: string
  value: string
  options: [string, string][]
  disabled: boolean
  onPick: (value: string) => void
}) {
  return (
    <Field name={name}>
      <ActionMenu
        title={`${name}: ${value}`}
        label={value}
        options={options}
        disabled={disabled}
        onPick={onPick}
        className="w-full"
      />
    </Field>
  )
}

function Timer({ name, due, done }: { name: string; due: string | null; done: string | null }) {
  const now = useNow()
  if (!due) return null

  const left = Date.parse(due) - (done ? Date.parse(done) : now)
  const late = left < 0
  const text = done
    ? late
      ? `Missed by ${duration(left)}`
      : 'Met'
    : late
      ? `Overdue ${duration(left)}`
      : `${duration(left)} left`

  return (
    <Field name={name}>
      <span
        title={`Due ${new Date(due).toLocaleString()}`}
        className={cn('tabular-nums', late && 'font-medium text-red-700 dark:text-red-400')}
      >
        {text}
      </span>
    </Field>
  )
}

function Tags({ ticket, disabled }: { ticket: TicketDetail; disabled: boolean }) {
  const update = useUpdateTicket(ticket.number)
  const known = useTags()
  const [text, setText] = useState('')

  const add = () => {
    const name = text.trim().toLowerCase()
    setText('')
    if (!name || ticket.tags.includes(name)) return
    update.mutate({
      changes: { add_tags: [name] },
      apply: ({ tags }) => ({ tags: [...tags, name].sort() }),
    })
  }

  return (
    <div className="space-y-2">
      <h2 className="text-xs font-semibold text-muted-foreground uppercase">Tags</h2>
      {ticket.tags.length === 0 && <p className="text-sm text-muted-foreground">No tags</p>}
      <ul aria-label="Tags" className="flex flex-wrap gap-1">
        {ticket.tags.map((tag) => (
          <li key={tag}>
            <Badge variant="secondary" className="gap-1">
              {tag}
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Remove tag ${tag}`}
                  className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() =>
                    update.mutate({
                      changes: { remove_tags: [tag] },
                      apply: ({ tags }) => ({ tags: tags.filter((each) => each !== tag) }),
                    })
                  }
                >
                  <X aria-hidden className="size-3" />
                </button>
              )}
            </Badge>
          </li>
        ))}
      </ul>
      {!disabled && (
        <form
          className="flex gap-1"
          onSubmit={(event) => {
            event.preventDefault()
            add()
          }}
        >
          <Input
            aria-label="Add tag"
            list="ticket-tags"
            placeholder="Add tag"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <Button type="submit" variant="outline" size="sm">
            Add
          </Button>
          <datalist id="ticket-tags">
            {known.data?.map((tag) => (
              <option key={tag.id} value={tag.name} />
            ))}
          </datalist>
        </form>
      )}
    </div>
  )
}

/** The ticket's editable properties, its clocks, its requester and their rating. */
export function PropertiesPanel({ ticket }: { ticket: TicketDetail }) {
  const { me } = useMe()
  const lead = useIsLeadOrAdmin()
  const update = useUpdateTicket(ticket.number)
  const canUpdate = useCanUpdate(ticket)
  const disabled = !canUpdate
  const staff = useStaff()
  const teams = useTeams()
  const categories = useCategories()

  // Agents may only take a ticket or let it go.
  const assignees = lead ? staff : me ? [me.user] : []
  const byId = <T extends { id: number }>(list: T[], value: string) =>
    list.find((each) => String(each.id) === value) ?? null
  const withNone = (list: { id: number; name: string }[], none: string): [string, string][] => [
    [NONE, none],
    ...list.map((each): [string, string] => [String(each.id), each.name]),
  ]

  return (
    <div className="space-y-5">
      <section aria-label="Properties" className="space-y-2">
        {disabled && ticket.assignee && (
          <p className="text-xs text-muted-foreground">
            Assigned to {ticket.assignee.name}. Only they, a lead or an admin can change it.
          </p>
        )}
        <Choice
          name="Status"
          value={label(ticket.status)}
          disabled={disabled}
          options={STATUSES.filter((each) => each !== 'new').map((each) => [each, label(each)])}
          onPick={(value) => {
            const status = value as TicketStatus
            update.mutate({ changes: { status }, apply: () => ({ status }) })
          }}
        />
        <Choice
          name="Priority"
          value={label(ticket.priority)}
          disabled={disabled}
          options={PRIORITIES.map((each) => [each, label(each)])}
          onPick={(value) => {
            const priority = value as TicketPriority
            update.mutate({ changes: { priority }, apply: () => ({ priority }) })
          }}
        />
        <Choice
          name="Assignee"
          value={ticket.assignee?.name ?? 'Unassigned'}
          disabled={disabled}
          options={withNone(assignees, 'Unassigned')}
          onPick={(value) => {
            const person = byId(assignees, value)
            update.mutate({
              changes: { assignee_id: person?.id ?? null },
              apply: () => ({
                assignee: person && { id: person.id, name: person.name, avatar_color: null },
              }),
            })
          }}
        />
        <Choice
          name="Team"
          value={ticket.team?.name ?? 'No team'}
          disabled={disabled}
          options={withNone(teams.data ?? [], 'No team')}
          onPick={(value) => {
            const team = byId(teams.data ?? [], value)
            update.mutate({
              changes: { team_id: team?.id ?? null },
              apply: () => ({ team: team && { id: team.id, name: team.name } }),
            })
          }}
        />
        <Choice
          name="Category"
          value={ticket.category?.name ?? 'No category'}
          disabled={disabled}
          options={withNone(categories.data ?? [], 'No category')}
          onPick={(value) => {
            const category = byId(categories.data ?? [], value)
            update.mutate({
              changes: { category_id: category?.id ?? null },
              apply: () => ({ category }),
            })
          }}
        />
      </section>

      <Tags ticket={ticket} disabled={disabled} />

      {(ticket.sla.first_response_due_at || ticket.sla.resolution_due_at) && (
        <section aria-label="SLA" className="space-y-1">
          <h2 className="text-xs font-semibold text-muted-foreground uppercase">SLA</h2>
          <Timer name="First reply" due={ticket.sla.first_response_due_at} done={ticket.first_responded_at} />
          <Timer name="Resolution" due={ticket.sla.resolution_due_at} done={ticket.solved_at} />
        </section>
      )}

      <RequesterCard ticket={ticket} />

      {ticket.csat_score !== null && (
        <section aria-label="Satisfaction" className="space-y-1 text-sm">
          <h2 className="text-xs font-semibold text-muted-foreground uppercase">Satisfaction</h2>
          <p className="flex items-center gap-1">
            <Star aria-hidden className="size-4 fill-amber-400 text-amber-500" />
            {ticket.csat_score} out of 5
          </p>
          {ticket.csat_comment && <p className="text-muted-foreground">“{ticket.csat_comment}”</p>}
        </section>
      )}
    </div>
  )
}
