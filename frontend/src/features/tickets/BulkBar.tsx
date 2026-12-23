import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { ActionMenu } from './ActionMenu'
import { Input } from '@/components/ui/input'
import { useMe } from '@/features/auth/useMe'
import { label } from '@/lib/format'
import type { BulkChanges, Ticket, TicketPriority, TicketStatus } from '@/lib/types'
import { useStaff, useTeams } from './api'
import { PRIORITIES, STATUSES } from './filters'

interface BulkBarProps {
  selected: Ticket[]
  pending: boolean
  /** Selected tickets an agent may not change. */
  others: number
  onApply: (changes: BulkChanges, onSuccess?: () => void) => void
  onClear: () => void
}

export function BulkBar({ selected, pending, others, onApply, onClear }: BulkBarProps) {
  const { me, can } = useMe()
  const staff = useStaff()
  const teams = useTeams().data ?? []
  const [tag, setTag] = useState('')

  // Every one of them would be refused.
  const disabled = pending || others === selected.length

  const tags = (key: 'add_tags' | 'remove_tags') => {
    const names = tag.split(',').map((name) => name.trim()).filter(Boolean)
    if (!names.length) return
    // Kept until it has worked, so a failure does not lose the typing.
    onApply({ [key]: names }, () => setTag(''))
  }
  const addTags = (event: FormEvent) => {
    event.preventDefault()
    if (!disabled) tags('add_tags')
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
      <Button size="sm" disabled={disabled} onClick={() => onApply({ assignee_id: me?.user.id })}>
        Assign to me
      </Button>
      <ActionMenu
        title="Assign"
        disabled={disabled}
        options={[
          ['none', 'Unassigned'],
          // Agents may hand tickets to nobody but themselves.
          ...(can('bulk_assign_any')
            ? staff.map((person): [string, string] => [String(person.id), person.name])
            : []),
        ]}
        onPick={(value) => onApply({ assignee_id: value === 'none' ? null : Number(value) })}
      />
      <ActionMenu
        title="Set status"
        disabled={disabled}
        options={STATUSES.map((status) => [status, label(status)])}
        onPick={(value) => onApply({ status: value as TicketStatus })}
      />
      <ActionMenu
        title="Set priority"
        disabled={disabled}
        options={PRIORITIES.map((priority) => [priority, label(priority)])}
        onPick={(value) => onApply({ priority: value as TicketPriority })}
      />
      <ActionMenu
        title="Set team"
        disabled={disabled}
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
        <Button type="submit" variant="outline" size="sm" disabled={disabled || !tag.trim()}>
          Add
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || !tag.trim()}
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
