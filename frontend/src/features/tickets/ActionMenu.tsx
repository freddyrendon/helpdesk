import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

/**
 * A menu whose choice takes effect only when picked: unlike a select, arrowing or
 * typing on the closed control does nothing.
 */
export function ActionMenu({
  title,
  label = title,
  options,
  onPick,
  disabled,
  className,
}: {
  title: string
  /** Text on the button, when it differs from its name. */
  label?: string
  options: [string, string][]
  onPick: (value: string) => void
  disabled?: boolean
  className?: string
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          aria-label={title}
          disabled={disabled}
          className={cn('justify-between', className)}
        >
          <span className="truncate">{label}</span>
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-72 min-w-44">
        {options.map(([value, text]) => (
          <DropdownMenuItem key={value} onSelect={() => onPick(value)}>
            {text}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
