import { ChevronDown, ChevronUp, ChevronsUp, Minus } from 'lucide-react'
import { label } from '@/lib/format'
import type { TicketPriority } from '@/lib/types'
import { cn } from '@/lib/utils'

const PRIORITY = {
  low: [ChevronDown, 'text-muted-foreground'],
  normal: [Minus, 'text-muted-foreground'],
  high: [ChevronUp, 'text-amber-600 dark:text-amber-400'],
  urgent: [ChevronsUp, 'text-red-600 dark:text-red-400'],
} as const

export function PriorityBadge({ priority }: { priority: TicketPriority }) {
  const [Icon, tone] = PRIORITY[priority]
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-medium', tone)}>
      <Icon aria-hidden className="size-3.5" />
      {label(priority)}
    </span>
  )
}
