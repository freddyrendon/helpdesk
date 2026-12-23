import { SearchX, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'

export function Page({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn('mx-auto w-full max-w-4xl space-y-6 px-4 py-8', className)}>{children}</div>
  )
}

export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Loading</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full" />
      ))}
    </div>
  )
}

/** A 404 gets `missing` as its title; anything else offers a retry. */
export function LoadError({
  error,
  retry,
  missing,
  action,
}: {
  error: unknown
  retry: () => void
  missing: string
  action?: ReactNode
}) {
  const notFound = error instanceof ApiError && error.status === 404
  const Icon = notFound ? SearchX : TriangleAlert

  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <Icon aria-hidden className="size-8 text-muted-foreground" />
      <h1 className="text-xl font-semibold">{notFound ? missing : 'Something went wrong'}</h1>
      {notFound ? (
        action
      ) : (
        <Button variant="outline" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  )
}
