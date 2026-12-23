import { Bookmark, Inbox, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { NativeSelect } from '@/components/NativeSelect'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { errorText } from '@/features/auth/session'
import { useMe } from '@/features/auth/useMe'
import { useMediaQuery } from '@/lib/media'
import type { SavedView } from '@/lib/types'
import { cn } from '@/lib/utils'
import { useCreateView, useViewCounts, viewFilters } from './api'
import { filtersForView, type Filters } from './filters'

export function SavedViewsSidebar({
  views,
  activeId,
  unfiltered,
}: {
  views: SavedView[]
  activeId: number | undefined
  unfiltered: boolean
}) {
  const navigate = useNavigate()
  const narrow = useMediaQuery('(max-width: 1023px)')
  const [all, ...counts] = useViewCounts([{}, ...viewFilters(views)])
  const entries = [
    { id: 0, name: 'All tickets', to: '/app/tickets', count: all, icon: Inbox, active: unfiltered },
    ...views.map((view, index) => ({
      id: view.id,
      name: view.name,
      to: `/app/tickets?view=${view.id}`,
      count: counts[index],
      icon: view.shared ? Users : Bookmark,
      active: view.id === activeId,
    })),
  ]

  if (narrow) {
    return (
      <NativeSelect
        aria-label="View"
        value={entries.find((entry) => entry.active)?.to ?? ''}
        onChange={(event) => void navigate(event.target.value)}
        className="w-full"
      >
        <option value="" disabled>
          Custom filters
        </option>
        {entries.map((entry) => (
          <option key={entry.id} value={entry.to}>
            {entry.name} {entry.count === undefined ? '' : `(${entry.count})`}
          </option>
        ))}
      </NativeSelect>
    )
  }

  return (
    <nav aria-label="Saved views" className="w-52 shrink-0 space-y-0.5 border-r p-3">
      <h2 className="px-2 pb-1 text-xs font-medium text-muted-foreground">Views</h2>
      {entries.map(({ id, name, to, count, icon: Icon, active }) => (
        <Link
          key={id}
          to={to}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
            active && 'bg-accent font-medium',
          )}
        >
          <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="flex-1 truncate">{name}</span>
          <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
        </Link>
      ))}
    </nav>
  )
}

function SaveViewForm({ filters, onSaved }: { filters: Filters; onSaved: (view: SavedView) => void }) {
  const { can } = useMe()
  const [name, setName] = useState('')
  const [shared, setShared] = useState(false)
  const create = useCreateView(onSaved)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    create.mutate({ name: name.trim(), shared, filters: filtersForView(filters) })
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block space-y-1 text-sm font-medium">
        Name
        <Input value={name} onChange={(event) => setName(event.target.value)} required maxLength={100} />
      </label>
      {can('manage_shared_views') && (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={shared} onCheckedChange={(on) => setShared(on === true)} />
          Share with the whole team
        </label>
      )}
      {create.error && (
        <p role="alert" className="text-sm text-destructive">
          {errorText(create.error)}
        </p>
      )}
      <DialogFooter>
        <Button type="submit" disabled={!name.trim() || create.isPending}>
          Save
        </Button>
      </DialogFooter>
    </form>
  )
}

export function SaveViewDialog({
  open,
  onOpenChange,
  filters,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  filters: Filters
  onSaved: (view: SavedView) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save view</DialogTitle>
          <DialogDescription>Keep the current filters in the sidebar.</DialogDescription>
        </DialogHeader>
        <SaveViewForm filters={filters} onSaved={onSaved} />
      </DialogContent>
    </Dialog>
  )
}
