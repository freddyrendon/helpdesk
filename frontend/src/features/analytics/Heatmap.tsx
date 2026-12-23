import { useRef, useState, type KeyboardEvent } from 'react'
import { cn } from '@/lib/utils'
import type { AnalyticsReport } from './api'
import { ChartCard, type CardState } from './ChartCard'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** The working week first. */
const ORDER = [1, 2, 3, 4, 5, 6, 0]
const HOURS = Array.from({ length: 24 }, (_, hour) => hour)
const STEPS = ['bg-muted', 'bg-(--viz-heat-1)', 'bg-(--viz-heat-2)', 'bg-(--viz-heat-3)', 'bg-(--viz-heat-4)']

const clock = (hour: number) => `${String(hour).padStart(2, '0')}:00`

interface Props {
  cells?: AnalyticsReport['heatmap']
  timeZone: string
  state: CardState
}

export function Heatmap({ cells = [], timeZone, state }: Props) {
  const sorted = [...cells].sort(
    (a, b) => ORDER.indexOf(a.dow) - ORDER.indexOf(b.dow) || a.hour - b.hour,
  )

  return (
    <ChartCard
      title="Busiest hours"
      description={`When tickets were created, ${timeZone} time`}
      state={state}
      empty={!cells.length && 'No tickets in this range'}
      table={{
        columns: ['Day', 'Hour', 'Tickets'],
        rows: sorted.map((cell) => ({
          key: `${cell.dow}-${cell.hour}`,
          cells: [DAYS[cell.dow], clock(cell.hour), cell.count],
        })),
      }}
      className="lg:col-span-2"
    >
      <Grid cells={cells} />
    </ChartCard>
  )
}

/** One tab stop; the arrow keys move between hours. */
function Grid({ cells }: { cells: AnalyticsReport['heatmap'] }) {
  const counts = new Map(cells.map((cell) => [`${cell.dow}-${cell.hour}`, cell.count]))
  const max = Math.max(1, ...counts.values())
  const [cursor, setCursor] = useState({ row: 0, hour: 0 })
  const [pointed, setPointed] = useState<string>()
  const refs = useRef(new Map<string, HTMLDivElement>())

  const move = (event: KeyboardEvent) => {
    const { row, hour } = cursor
    const next = {
      ArrowLeft: { row, hour: Math.max(0, hour - 1) },
      ArrowRight: { row, hour: Math.min(23, hour + 1) },
      ArrowUp: { row: Math.max(0, row - 1), hour },
      ArrowDown: { row: Math.min(ORDER.length - 1, row + 1), hour },
      Home: { row, hour: 0 },
      End: { row, hour: 23 },
    }[event.key]
    if (!next) return
    event.preventDefault()
    refs.current.get(`${next.row}-${next.hour}`)?.focus()
  }

  return (
    <>
      <div className="overflow-x-auto">
        <div role="grid" aria-label="Tickets by weekday and hour" className="min-w-xl space-y-0.5">
          {ORDER.map((dow, row) => (
            <div key={dow} role="row" className="flex gap-0.5">
              <div role="rowheader" aria-label={DAYS[dow]} className="w-9 text-xs text-muted-foreground">
                {DAYS[dow].slice(0, 3)}
              </div>
              {HOURS.map((hour) => {
                const value = counts.get(`${dow}-${hour}`) ?? 0
                const text = `${DAYS[dow]} ${clock(hour)}, ${value} ${value === 1 ? 'ticket' : 'tickets'}`
                const current = cursor.row === row && cursor.hour === hour
                return (
                  <div
                    key={hour}
                    ref={(node) => {
                      if (node) refs.current.set(`${row}-${hour}`, node)
                    }}
                    role="gridcell"
                    aria-label={text}
                    title={text}
                    tabIndex={current ? 0 : -1}
                    onFocus={() => {
                      setCursor({ row, hour })
                      setPointed(text)
                    }}
                    onPointerEnter={() => setPointed(text)}
                    onKeyDown={move}
                    className={cn(
                      'h-5 flex-1 rounded-sm outline-none hover:ring-2 hover:ring-foreground focus-visible:ring-2 focus-visible:ring-foreground',
                      STEPS[Math.ceil((value / max) * (STEPS.length - 1))],
                    )}
                  />
                )
              })}
            </div>
          ))}
          <div aria-hidden className="flex gap-0.5 pt-1 text-xs text-muted-foreground tabular-nums">
            <div className="w-9" />
            {HOURS.map((hour) => (
              <div key={hour} className="flex-1">
                {hour % 3 === 0 && clock(hour).slice(0, 2)}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <p aria-hidden>{pointed ?? 'Point at or focus an hour for its count'}</p>
        <p className="flex items-center gap-1">
          0
          {STEPS.map((step) => (
            <span key={step} aria-hidden className={cn('size-3 rounded-sm', step)} />
          ))}
          {max}
          <span className="sr-only"> tickets per hour, lightest to strongest</span>
        </p>
      </div>
    </>
  )
}
