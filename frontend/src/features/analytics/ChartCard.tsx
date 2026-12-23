import { useId, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'

/** Where the one report request stands; every card shows its own version of it. */
export type CardState = 'loading' | 'error' | 'ready'

export interface DataTable {
  columns: string[]
  /** `key` identifies the row; its label may repeat. */
  rows: { key: string; cells: (string | number)[] }[]
}

interface ChartCardProps {
  title: string
  description?: string
  state: CardState
  /** Said instead of an empty chart. */
  empty?: string | false
  /** The chart's figures as a table, behind a toggle. */
  table?: DataTable
  className?: string
  children: ReactNode
}

export function ChartCard(props: ChartCardProps) {
  const { title, description, state, empty, table, className, children } = props
  const [showTable, setShowTable] = useState(false)
  const id = useId()
  const hasData = state === 'ready' && !empty

  return (
    <section
      aria-labelledby={id}
      className={cn('flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4', className)}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id={id} className="font-medium">
            {title}
          </h2>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        {table && hasData && (
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={showTable}
            aria-label={`${showTable ? 'Hide' : 'Show'} table: ${title}`}
            onClick={() => setShowTable(!showTable)}
          >
            {showTable ? 'Hide table' : 'Show table'}
          </Button>
        )}
      </div>

      {state === 'loading' && (
        <div role="status" aria-label={`Loading ${title}`}>
          <Skeleton className="h-48 w-full" />
        </div>
      )}
      {state === 'error' && <Notice>Couldn’t load this chart</Notice>}
      {state === 'ready' && empty && <Notice>{empty}</Notice>}
      {hasData && children}

      {table && hasData && showTable && (
        // Focusable so the keyboard can scroll a long range.
        <div tabIndex={0} role="group" aria-label={`${title} data`} className="max-h-64 overflow-auto">
          <Table className="tabular-nums">
            <caption className="sr-only">{title}</caption>
            <TableHeader>
              <TableRow>
                {table.columns.map((column) => (
                  <TableHead key={column}>{column}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {table.rows.map((row) => (
                <TableRow key={row.key}>
                  {row.cells.map((cell, index) => (
                    <TableCell key={table.columns[index]}>{cell}</TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  )
}

const Notice = ({ children }: { children: ReactNode }) => (
  <p className="flex min-h-48 items-center justify-center text-sm text-muted-foreground">{children}</p>
)
