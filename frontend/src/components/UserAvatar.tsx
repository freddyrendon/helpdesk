import { cn } from '@/lib/utils'

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')

/** Decorative: always rendered next to the person's name. */
export function UserAvatar({
  name,
  color,
  className,
}: {
  name: string
  color: string | null
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white',
        className,
      )}
      style={{ backgroundColor: color ?? '#475569' }}
    >
      {initials(name)}
    </span>
  )
}
