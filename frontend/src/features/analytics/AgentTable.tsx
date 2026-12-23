import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { AnalyticsReport } from './api'
import { ChartCard, type CardState } from './ChartCard'
import { count, minutes, rating } from './format'

interface Props {
  agents?: AnalyticsReport['by_agent']
  /** An agent's report holds only their own row. */
  own: boolean
  state: CardState
}

export function AgentTable({ agents = [], own, state }: Props) {
  const title = own ? 'My numbers' : 'Agent leaderboard'
  const ranked = [...agents].sort(
    (a, b) => b.solved - a.solved || a.agent.name.localeCompare(b.agent.name),
  )

  return (
    <ChartCard
      title={title}
      description="Assigned counts tickets created in this range; solved and CSAT, tickets solved in it"
      state={state}
      empty={!agents.length && 'No agent activity in this range'}
      className="lg:col-span-2"
    >
      <Table className="tabular-nums">
        <caption className="sr-only">{title}</caption>
        <TableHeader>
          <TableRow>
            <TableHead>Agent</TableHead>
            <TableHead className="text-right">Assigned</TableHead>
            <TableHead className="text-right">Solved</TableHead>
            <TableHead className="text-right">Median first response</TableHead>
            <TableHead className="text-right">CSAT</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ranked.map((row) => (
            <TableRow key={row.agent.id}>
              <TableCell>{row.agent.name}</TableCell>
              <TableCell className="text-right">{count(row.assigned)}</TableCell>
              <TableCell className="text-right">{count(row.solved)}</TableCell>
              <TableCell className="text-right">{minutes(row.median_first_response_minutes)}</TableCell>
              <TableCell className="text-right">{rating(row.csat_avg)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ChartCard>
  )
}
