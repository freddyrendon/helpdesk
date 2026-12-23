import { Loader2 } from 'lucide-react'

export function FullPageLoader() {
  return (
    <div role="status" className="flex min-h-svh items-center justify-center">
      <Loader2 aria-hidden className="size-6 animate-spin text-muted-foreground" />
      <span className="sr-only">Loading</span>
    </div>
  )
}
