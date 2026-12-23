import { Skeleton } from '@/components/ui/skeleton'

export function TicketSkeleton() {
  return (
    <div role="status" aria-label="Loading ticket" className="space-y-3 p-4">
      <Skeleton className="h-7 w-2/3" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-32 w-full" />
    </div>
  )
}
