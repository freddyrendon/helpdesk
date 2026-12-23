import { useState, type FormEvent } from 'react'
import { NativeSelect } from '@/components/NativeSelect'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useMe } from '@/features/auth/useMe'
import { label } from '@/lib/format'
import type { BulkChanges, Ticket, TicketPriority, TicketStatus } from '@/lib/types'
import { useStaff, useTeams } from './api'
import { PRIORITIES, STATUSES } from './filters'

interface BulkBarProps {
  selected: Ticket[]
  pending: boolean
  onApply: (changes: BulkChanges) => void
  onClear: () => void
}

/** An action menu: picking an option applies it, and the menu goes back to its title. */
function Action({
  title,
  options,
  onPick,
  disabled,
}: {
  title: string
  options: [string, string][]
  onPick: (value: string) => void
  disabled: boolean
}) {
  return (
    <NativeSelect
      aria-label={title}
      value=""
      disabled={disabled}
      onChange={(event) => onPick(event.target.value)}
    >
      <option value="" disabled>
        {title}
      </option>
      {options.map(([value, text]) => (
        <option key={value} value={value}>
          {text}
        </option>
      ))}
    </NativeSelect>
  )
}

export function BulkBar({ selected, pending, onApply, onClear }: BulkBarProps) {
  const { me, can } = useMe()
  const staff = useStaff()
  const teams = useTeams().data ?? []
  const [tag, setTag] = useState('')

  const others = can('bulk_assign_any')
    ? 0
    : selected.filter((ticket) => ticket.assignee && ticket.assignee.id !== me?.user.id).length

  const tags = (key: 'add_tags' | 'remove_tags') => {
    const names = tag.split(',').map((name) => name.trim()).filter(Boolean)
    if (!names.length) return
    onApply({ [key]: names })
    setTag('')
  }
  const addTags = (event: FormEvent) => {
    event.preventDefault()
    tags('add_tags')
  }

  return (
    <div
      role="toolbar"
      aria-label="Bulk actions"
      className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/60 p-2 text-sm"
    >
      <span className="px-1 font-medium" aria-live="polite">
        {selected.length} selected
      </span>
      <Button size="sm" disabled={pending} onClick={() => onApply({ assignee_id: me?.user.id })}>
        Assign to me
      </Button>
      <Action
        title="Assign"
        disabled={pending}
        options={[
          ['none', 'Unassigned'],
          // Agents may hand tickets to nobody but themselves.
          ...(can('bulk_assign_any')
            ? staff.map((person): [string, string] => [String(person.id), person.name])
            : []),
        ]}
        onPick={(value) => onApply({ assignee_id: value === 'none' ? null : Number(value) })}
      />
      <Action
        title="Set status"
        disabled={pending}
        options={STATUSES.map((status) => [status, label(status)])}
        onPick={(value) => onApply({ status: value as TicketStatus })}
      />
      <Action
        title="Set priority"
        disabled={pending}
        options={PRIORITIES.map((priority) => [priority, label(priority)])}
        onPick={(value) => onApply({ priority: value as TicketPriority })}
      />
      <Action
        title="Set team"
        disabled={pending}
        options={[['none', 'No team'], ...teams.map((team): [string, string] => [String(team.id), team.name])]}
        onPick={(value) => onApply({ team_id: value === 'none' ? null : Number(value) })}
      />
      <form onSubmit={addTags} className="flex items-center gap-1">
        <Input
          aria-label="Tags"
          placeholder="Tags, comma separated"
          value={tag}
          onChange={(event) => setTag(event.target.value)}
          className="h-8 w-44 bg-background"
        />
        <Button type="submit" variant="outline" size="sm" disabled={pending || !tag.trim()}>
          Add
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending || !tag.trim()}
          onClick={() => tags('remove_tags')}
        >
          Remove
        </Button>
      </form>
      <Button variant="ghost" size="sm" onClick={onClear}>
        Clear selection
      </Button>
      {others > 0 && (
        <p className="w-full px-1 text-xs text-muted-foreground">
          {others} assigned to someone else: only a lead or admin can change {others === 1 ? 'it' : 'them'}.
        </p>
      )}
    </div>
  )
}
