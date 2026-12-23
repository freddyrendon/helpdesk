import { useId } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import type { AnalyticsReport } from './api'
import { count, minutes, percent, rating } from './format'

export function KpiTiles({ summary }: { summary?: AnalyticsReport['summary'] }) {
  const tiles = [
    { label: 'Created', value: summary && count(summary.created) },
    { label: 'Solved', value: summary && count(summary.solved) },
    { label: 'Backlog', value: summary && count(summary.backlog), hint: 'Unsolved right now' },
    {
      label: 'Median first response',
      value: summary && minutes(summary.median_first_response_minutes),
      hint: 'Clock time',
    },
    {
      label: 'Median resolution',
      value: summary && minutes(summary.median_resolution_minutes),
      hint: 'Clock time',
    },
    { label: 'SLA attainment', value: summary && percent(summary.sla_attainment_pct) },
    {
      label: 'CSAT',
      value: summary && (summary.csat_avg === null ? '—' : `${rating(summary.csat_avg)} / 5`),
      hint:
        summary &&
        (summary.csat_responses === 0
          ? 'No ratings yet'
          : `${count(summary.csat_responses)} ${summary.csat_responses === 1 ? 'rating' : 'ratings'}`),
    },
  ]

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
      {tiles.map((tile) => (
        <Tile key={tile.label} {...tile} />
      ))}
    </div>
  )
}

function Tile({ label, value, hint }: { label: string; value?: string; hint?: string }) {
  const id = useId()

  return (
    <div role="group" aria-labelledby={id} className="rounded-xl border bg-card p-3">
      <p id={id} className="text-xs text-muted-foreground">
        {label}
      </p>
      {value === undefined ? (
        <Skeleton className="mt-1 h-8 w-16" />
      ) : (
        <p className="text-2xl font-semibold">{value}</p>
      )}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}
