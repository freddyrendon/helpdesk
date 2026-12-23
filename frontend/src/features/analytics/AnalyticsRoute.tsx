import { lazy, Suspense } from 'react'
import { Skeleton } from '@/components/ui/skeleton'

// The charting library is only downloaded by those who open the dashboard.
const DashboardPage = lazy(() =>
  import('./DashboardPage').then((module) => ({ default: module.DashboardPage })),
)

export const AnalyticsRoute = () => (
  <Suspense
    fallback={
      <div role="status" aria-label="Loading" className="p-6">
        <Skeleton className="h-64 w-full" />
      </div>
    }
  >
    <DashboardPage />
  </Suspense>
)
