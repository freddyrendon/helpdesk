import { useState, type FormEvent } from 'react'
import { NativeSelect } from '@/components/NativeSelect'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { errorText } from '@/features/auth/session'
import { useMe } from '@/features/auth/useMe'
import { label } from '@/lib/format'
import type { Ticket, TicketPriority } from '@/lib/types'
import { useCategories, useCreateTicket, useRequesters, useStaff, useTeams } from './api'
import { PRIORITIES } from './filters'

function NewTicketForm({ onCreated }: { onCreated: (ticket: Ticket) => void }) {
  const { me, can } = useMe()
  const requesters = useRequesters()
  const staff = useStaff()
  const teams = useTeams().data ?? []
  const categories = useCategories().data ?? []
  const create = useCreateTicket(onCreated)
  const [fields, setFields] = useState({
    requester: '',
    subject: '',
    description: '',
    priority: 'normal',
    category: '',
    team: '',
    assignee: '',
    tags: '',
  })

  const bind = (key: keyof typeof fields) => ({
    value: fields[key],
    onChange: (event: { target: { value: string } }) => {
      const { value } = event.target
      setFields((current) => ({ ...current, [key]: value }))
    },
  })
  const id = (value: string) => (value ? Number(value) : undefined)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const tags = fields.tags.split(',').map((tag) => tag.trim()).filter(Boolean)
    create.mutate({
      requester_id: Number(fields.requester),
      subject: fields.subject.trim(),
      description: fields.description.trim(),
      priority: fields.priority as TicketPriority,
      category_id: id(fields.category),
      team_id: id(fields.team),
      assignee_id: id(fields.assignee),
      tags: tags.length ? tags : undefined,
    })
  }

  const assignees = can('bulk_assign_any') ? staff : me ? [me.user] : []
  const select = (
    key: keyof typeof fields,
    title: string,
    empty: string,
    records: { id: number; name: string }[],
    required = false,
  ) => (
    <label className="block space-y-1 text-sm font-medium">
      {title}
      <NativeSelect {...bind(key)} required={required} className="w-full font-normal">
        <option value="">{empty}</option>
        {records.map((record) => (
          <option key={record.id} value={record.id}>
            {record.name}
          </option>
        ))}
      </NativeSelect>
    </label>
  )

  return (
    <form onSubmit={submit} className="space-y-3">
      {select('requester', 'Requester', 'Choose a customer', requesters, true)}
      <label className="block space-y-1 text-sm font-medium">
        Subject
        <Input {...bind('subject')} required maxLength={200} />
      </label>
      <label className="block space-y-1 text-sm font-medium">
        Description
        <Textarea {...bind('description')} required rows={4} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm font-medium">
          Priority
          <NativeSelect {...bind('priority')} className="w-full font-normal">
            {PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {label(priority)}
              </option>
            ))}
          </NativeSelect>
        </label>
        {select('category', 'Category', 'No category', categories)}
        {select('team', 'Team', 'No team', teams)}
        {select('assignee', 'Assignee', 'Unassigned', assignees)}
      </div>
      <label className="block space-y-1 text-sm font-medium">
        Tags
        <Input {...bind('tags')} placeholder="Comma separated" />
      </label>
      {create.error && (
        <p role="alert" className="text-sm text-destructive">
          {errorText(create.error)}
        </p>
      )}
      <DialogFooter>
        <Button type="submit" disabled={create.isPending}>
          Create ticket
        </Button>
      </DialogFooter>
    </form>
  )
}

export function NewTicketDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (ticket: Ticket) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New ticket</DialogTitle>
          <DialogDescription>Open a ticket on a customer's behalf.</DialogDescription>
        </DialogHeader>
        <NewTicketForm onCreated={onCreated} />
      </DialogContent>
    </Dialog>
  )
}
