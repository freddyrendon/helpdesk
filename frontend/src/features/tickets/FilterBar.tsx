import { ChevronDown, Search, X } from 'lucide-react'
import { useEffect, useRef, useState, type Ref } from 'react'
import { useLocation, useNavigationType } from 'react-router'
import { NativeSelect } from '@/components/NativeSelect'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { label } from '@/lib/format'
import { useCategories, useStaff, useTags, useTeams } from './api'
import { list, PRIORITIES, STATUSES, type FilterKey, type Filters } from './filters'

interface FilterBarProps {
  filters: Filters
  onChange: (changes: Filters, options?: { replace?: boolean }) => void
  onClear: () => void
  searchRef: Ref<HTMLInputElement>
}

function SearchBox({ value, onSearch, ref }: { value: string; onSearch: (q: string) => void; ref: Ref<HTMLInputElement> }) {
  const [text, setText] = useState(value)
  const location = useLocation()
  const navigation = useNavigationType()
  const [seen, setSeen] = useState(location.key)
  // Clear, a saved view or Back: show what the URL says and forget any pending search.
  if (location.key !== seen) {
    setSeen(location.key)
    // History keeps the state, so a Back or Forward to an edit must still sync.
    const ownEdit = navigation !== 'POP' && (location.state as { edit?: boolean } | null)?.edit
    if (!ownEdit) setText(value)
  }

  const search = useRef(onSearch)
  useEffect(() => {
    search.current = onSearch
  })
  useEffect(() => {
    if (text.trim() === value) return
    const timer = window.setTimeout(() => search.current(text.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [text, value])

  return (
    <div className="relative w-full sm:w-56">
      <Search aria-hidden className="absolute top-2 left-2 size-4 text-muted-foreground" />
      <Input
        ref={ref}
        type="search"
        aria-label="Search tickets"
        placeholder="Search tickets  /"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => event.key === 'Escape' && event.currentTarget.blur()}
        className="h-8 pl-8"
      />
    </div>
  )
}

function MultiSelect({
  title,
  options,
  value,
  onChange,
}: {
  title: string
  options: string[]
  value: string | undefined
  onChange: (value: string) => void
}) {
  const chosen = list(value)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" aria-label={title}>
          {title}
          {chosen.length > 0 && (
            <span className="rounded bg-muted px-1 text-xs tabular-nums">{chosen.length}</span>
          )}
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-40">
        {options.map((option) => (
          <DropdownMenuCheckboxItem
            key={option}
            checked={chosen.includes(option)}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(on) =>
              onChange(
                options
                  .filter((each) => (each === option ? on : chosen.includes(each)))
                  .join(','),
              )
            }
          >
            {label(option)}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function FilterBar({ filters, onChange, onClear, searchRef }: FilterBarProps) {
  const staff = useStaff()
  const teams = useTeams().data ?? []
  const categories = useCategories().data ?? []
  const tags = useTags().data ?? []

  const select = (key: FilterKey, title: string, any: string, options: [string, string][]) => (
    <NativeSelect
      aria-label={title}
      value={filters[key] ?? ''}
      onChange={(event) => onChange({ [key]: event.target.value })}
    >
      <option value="">{any}</option>
      {options.map(([value, text]) => (
        <option key={value} value={value}>
          {text}
        </option>
      ))}
    </NativeSelect>
  )
  const byId = (records: { id: number; name: string }[]): [string, string][] =>
    records.map((record) => [String(record.id), record.name])
  const date = (key: 'created_from' | 'created_to', title: string) => (
    <Input
      type="date"
      aria-label={title}
      title={title}
      value={filters[key] ?? ''}
      onChange={(event) => onChange({ [key]: event.target.value })}
      className="h-8 w-36"
    />
  )

  return (
    <div role="group" aria-label="Filters" className="flex flex-wrap items-center gap-2">
      <SearchBox
        ref={searchRef}
        value={filters.q ?? ''}
        onSearch={(q) => onChange({ q }, { replace: true })}
      />
      <MultiSelect
        title="Status"
        options={STATUSES}
        value={filters.status}
        onChange={(status) => onChange({ status })}
      />
      <MultiSelect
        title="Priority"
        options={PRIORITIES}
        value={filters.priority}
        onChange={(priority) => onChange({ priority })}
      />
      {select('assignee_id', 'Assignee', 'Any assignee', [
        ['me', 'Me'],
        ['none', 'Unassigned'],
        ...byId(staff),
      ])}
      {select('team_id', 'Team', 'Any team', [['none', 'No team'], ...byId(teams)])}
      {select('category_id', 'Category', 'Any category', [
        ['none', 'No category'],
        ...byId(categories),
      ])}
      {select(
        'tag',
        'Tag',
        'Any tag',
        tags.map((tag) => [tag.name, tag.name]),
      )}
      {select('sla', 'SLA', 'Any SLA', [
        ['breached', 'Breached'],
        ['due_soon', 'Due soon'],
        ['ok', 'On track'],
      ])}
      {date('created_from', 'Created from')}
      {date('created_to', 'Created to')}
      {select('sort', 'Sort', 'Default sort', [
        ['updated_desc', 'Last updated'],
        ['created_desc', 'Newest'],
        ['priority_desc', 'Priority'],
        ['due_asc', 'Due soonest'],
      ])}
      {Object.keys(filters).length > 0 && (
        <Button variant="ghost" size="sm" onClick={onClear}>
          <X aria-hidden />
          Clear
        </Button>
      )}
    </div>
  )
}
