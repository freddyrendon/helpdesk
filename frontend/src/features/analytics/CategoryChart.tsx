import type { AnalyticsReport } from './api'
import { BarList } from './BarList'
import { ChartCard, type CardState } from './ChartCard'

interface Props {
  categories?: AnalyticsReport['by_category']
  state: CardState
}

export function CategoryChart({ categories = [], state }: Props) {
  return (
    <ChartCard
      title="Tickets by category"
      description="Created in this range"
      state={state}
      empty={!categories.length && 'No tickets in this range'}
      table={{
        columns: ['Category', 'Tickets'],
        rows: categories.map((row) => ({ key: row.category, cells: [row.category, row.count] })),
      }}
    >
      <BarList items={categories.map((row) => ({ name: row.category, value: row.count }))} />
    </ChartCard>
  )
}
