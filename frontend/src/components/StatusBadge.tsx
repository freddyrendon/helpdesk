import { Badge } from '@/components/ui/badge'
import { label } from '@/lib/format'
import type { TicketStatus } from '@/lib/types'
import { cn } from '@/lib/utils'

const DOTS: Record<TicketStatus, string> = {
  new: 'bg-violet-500',
  open: 'bg-blue-500',
  pending: 'bg-amber-500',
  on_hold: 'bg-orange-500',
  solved: 'bg-emerald-500',
  closed: 'bg-slate-400',
}

export function StatusBadge({ status }: { status: TicketStatus }) {
  return (
    <Badge variant="outline" className="gap-1.5">
      <span aria-hidden className={cn('size-1.5 rounded-full', DOTS[status])} />
      {label(status)}
    </Badge>
  )
}
