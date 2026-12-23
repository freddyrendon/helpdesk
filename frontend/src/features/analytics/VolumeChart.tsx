import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { AnalyticsReport } from './api'
import { ChartCard, type CardState } from './ChartCard'
import { count, shortDay } from './format'

const SERIES = [
  { key: 'created', name: 'Created', color: 'var(--viz-1)' },
  { key: 'solved', name: 'Solved', color: 'var(--viz-2)' },
] as const

type Day = AnalyticsReport['series']['daily'][number]

export function VolumeChart({ daily = [], state }: { daily?: Day[]; state: CardState }) {
  const tick = { fill: 'var(--muted-foreground)', fontSize: 12 }
  const spansYears = daily.length > 0 && daily[0].date.slice(0, 4) !== daily.at(-1)!.date.slice(0, 4)
  const day = (date: string) => shortDay(date, spansYears)

  return (
    <ChartCard
      title="Created and solved"
      description="Tickets per day"
      state={state}
      empty={daily.every(({ created, solved }) => !created && !solved) && 'No tickets in this range'}
      table={{
        columns: ['Date', 'Created', 'Solved'],
        rows: daily.map(({ date, created, solved }) => ({
          key: date,
          cells: [day(date), created, solved],
        })),
      }}
      className="lg:col-span-2"
    >
      <ul aria-label="Legend" className="flex gap-4 text-xs text-muted-foreground">
        {SERIES.map((series) => (
          <li key={series.key} className="flex items-center gap-1.5">
            <LineKey color={series.color} />
            {series.name}
          </li>
        ))}
      </ul>
      <div className="h-60">
        {/* The initial size is replaced as soon as the container is measured. */}
        <ResponsiveContainer initialDimension={{ width: 600, height: 240 }}>
          <LineChart
            data={daily}
            title="Tickets created and solved per day; arrow keys step through the days"
            margin={{ top: 8, right: 12, bottom: 0, left: -20 }}
          >
            <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
            <XAxis
              dataKey="date"
              tickFormatter={day}
              tick={tick}
              tickLine={false}
              stroke="var(--viz-grid)"
              minTickGap={24}
            />
            <YAxis allowDecimals={false} tick={tick} tickLine={false} axisLine={false} />
            <Tooltip content={<Readout formatDay={day} />} cursor={{ stroke: 'var(--muted-foreground)' }} />
            {SERIES.map((series) => (
              <Line
                key={series.key}
                dataKey={series.key}
                name={series.name}
                stroke={series.color}
                strokeWidth={2}
                dot={daily.length === 1}
                activeDot={{ r: 4, stroke: 'var(--card)', strokeWidth: 2 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  )
}

const LineKey = ({ color }: { color: string }) => (
  <span aria-hidden className="inline-block h-0.5 w-3" style={{ backgroundColor: color }} />
)

interface ReadoutProps {
  /** Both filled in by the chart's tooltip. */
  active?: boolean
  payload?: readonly { payload: Day }[]
  formatDay: (date: string) => string
}

/** Both series at the day under the pointer or keyboard cursor. */
function Readout({ active, payload, formatDay }: ReadoutProps) {
  const day = payload?.[0]?.payload
  if (!active || !day) return null

  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <p className="text-muted-foreground">{formatDay(day.date)}</p>
      {SERIES.map((series) => (
        <p key={series.key} className="flex items-center gap-1.5">
          <LineKey color={series.color} />
          <strong className="tabular-nums">{count(day[series.key])}</strong>
          <span className="text-muted-foreground">{series.name}</span>
        </p>
      ))}
    </div>
  )
}
