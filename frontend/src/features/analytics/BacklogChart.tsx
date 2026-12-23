import { label } from '@/lib/format'
import type { AnalyticsReport } from './api'
import { BarList } from './BarList'
import { ChartCard, type CardState } from './ChartCard'

interface Props {
  backlog?: AnalyticsReport['backlog_by_status']
  state: CardState
}

export function BacklogChart({ backlog = [], state }: Props) {
  const items = backlog.map((row) => ({ name: label(row.status), value: row.count }))

  return (
    <ChartCard
      title="Backlog by status"
      description="Unsolved right now, whatever the date range"
      state={state}
      empty={items.every((item) => !item.value) && 'Nothing in the backlog'}
      table={{ columns: ['Status', 'Tickets'], rows: items.map((item) => ({ key: item.name, cells: [item.name, item.value] })) }}
    >
      <BarList items={items} />
    </ChartCard>
  )
}
