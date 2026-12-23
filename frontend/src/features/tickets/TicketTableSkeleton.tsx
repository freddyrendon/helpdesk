import { Skeleton } from '@/components/ui/skeleton'

export function TicketTableSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading tickets" role="status" className="space-y-2">
      {Array.from({ length: 10 }, (_, index) => (
        <Skeleton key={index} className="h-9 w-full" />
      ))}
    </div>
  )
}
