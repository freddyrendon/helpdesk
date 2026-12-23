import { useId, useState, type FormEvent } from 'react'
import { NativeSelect } from '@/components/NativeSelect'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { errorText } from '@/features/auth/session'
import { useMe } from '@/features/auth/useMe'
import { useTeams } from '@/features/tickets/api'
import { cn } from '@/lib/utils'
import { AgentTable } from './AgentTable'
import { useAnalytics } from './api'
import { BacklogChart } from './BacklogChart'
import { CategoryChart } from './CategoryChart'
import type { CardState } from './ChartCard'
import { addDays, today } from './format'
import { Heatmap } from './Heatmap'
import { KpiTiles } from './KpiTiles'
import { VolumeChart } from './VolumeChart'
import './viz.css'

const PRESETS = [7, 30, 90]

type Range = { days: number } | { from: string; to: string }

export function DashboardPage() {
  const { me, can } = useMe()
  const manager = can('view_org_analytics')
  const timeZone = me?.organization.time_zone ?? 'UTC'
  const [range, setRange] = useState<Range>({ days: 30 })
  const [customOpen, setCustomOpen] = useState(false)
  const [teamId, setTeamId] = useState('')

  const end = today(timeZone)
  const dates = 'days' in range ? { from: addDays(end, 1 - range.days), to: end } : range
  const query = useAnalytics({ ...dates, ...(manager && teamId && { team_id: teamId }) })
  const { data } = query
  const state: CardState = data ? 'ready' : query.isError ? 'error' : 'loading'

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-4 sm:p-6">
      <h1 className="text-2xl font-semibold tracking-tight">
        {manager ? 'Dashboard' : 'My performance'}
      </h1>

      <div className="flex flex-wrap items-end gap-3">
        <div role="group" aria-label="Date range" className="flex gap-1">
          {PRESETS.map((days) => (
            <RangeButton
              key={days}
              pressed={!customOpen && 'days' in range && range.days === days}
              onClick={() => {
                setCustomOpen(false)
                setRange({ days })
              }}
            >
              {days} days
            </RangeButton>
          ))}
          <RangeButton pressed={customOpen} onClick={() => setCustomOpen(true)}>
            Custom
          </RangeButton>
        </div>
        {customOpen && <CustomRange initial={dates} onApply={setRange} />}
        {manager && <TeamFilter value={teamId} onChange={setTeamId} />}
      </div>

      {state === 'error' && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive p-3">
          <p className="text-sm">{errorText(query.error)}</p>
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            Try again
          </Button>
        </div>
      )}

      {query.isRefetchError && (
        <p role="status" className="flex items-center gap-1 text-sm text-muted-foreground">
          <span>Couldn’t refresh —</span>
          <Button variant="link" size="sm" className="h-auto p-0" onClick={() => void query.refetch()}>
            Retry
          </Button>
        </p>
      )}

      {/* While a new range loads, the old figures stay, dimmed. */}
      <div
        aria-busy={query.isFetching}
        className={cn('space-y-4', query.isPlaceholderData && 'opacity-60')}
      >
        {state !== 'error' && <KpiTiles summary={data?.summary} />}
        <div className="grid gap-4 lg:grid-cols-2">
          <VolumeChart daily={data?.series.daily} state={state} />
          <BacklogChart backlog={data?.backlog_by_status} state={state} />
          <CategoryChart categories={data?.by_category} state={state} />
          <Heatmap cells={data?.heatmap} timeZone={timeZone} state={state} />
          <AgentTable agents={data?.by_agent} own={!manager} state={state} />
        </div>
      </div>
    </div>
  )
}

function RangeButton({ pressed, ...props }: React.ComponentProps<'button'> & { pressed: boolean }) {
  return (
    <Button
      type="button"
      size="sm"
      variant={pressed ? 'default' : 'outline'}
      aria-pressed={pressed}
      {...props}
    />
  )
}

interface CustomRangeProps {
  initial: { from: string; to: string }
  onApply: (range: { from: string; to: string }) => void
}

function CustomRange({ initial, onApply }: CustomRangeProps) {
  const [draft, setDraft] = useState(initial)
  const [error, setError] = useState('')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const problem =
      !draft.from || !draft.to
        ? 'Choose a start and an end date'
        : draft.from > draft.to
          ? 'Start date must not be after end date'
          : ''
    setError(problem)
    if (!problem) onApply(draft)
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2 text-sm">
      {(['from', 'to'] as const).map((field) => (
        <label key={field} className="flex items-center gap-1.5">
          {field === 'from' ? 'From' : 'To'}
          <Input
            type="date"
            value={draft[field]}
            onChange={(event) => setDraft({ ...draft, [field]: event.target.value })}
            className="w-auto"
          />
        </label>
      ))}
      <Button type="submit" size="sm" variant="secondary">
        Apply
      </Button>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </form>
  )
}

function TeamFilter({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { data: teams, isError, refetch } = useTeams()
  const id = useId()

  return (
    <div className="flex items-center gap-1.5 text-sm">
      <label htmlFor={id}>Team</label>
      {/* One select throughout, so it is not swapped out under the reader. */}
      <NativeSelect
        id={id}
        value={teams ? value : ''}
        disabled={!teams}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">
          {teams ? 'All teams' : isError ? 'Teams unavailable' : 'Loading teams…'}
        </option>
        {teams?.map((team) => (
          <option key={team.id} value={team.id}>
            {team.name}
          </option>
        ))}
      </NativeSelect>
      {!teams && isError && (
        <span className="flex items-center gap-1">
          —
          <Button variant="link" size="sm" className="h-auto p-0" onClick={() => void refetch()}>
            Retry
          </Button>
        </span>
      )}
    </div>
  )
}
