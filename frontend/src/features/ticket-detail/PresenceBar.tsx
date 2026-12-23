import { UserAvatar } from '@/components/UserAvatar'
import type { Viewer } from './api'

const firstName = (name: string) => name.split(' ')[0]

/** Who else has this ticket open. */
export function PresenceBar({ viewers }: { viewers: Viewer[] }) {
  return (
    <div aria-live="polite" className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
      {viewers.map((viewer) => (
        <span key={viewer.id} className="flex items-center gap-1.5">
          <UserAvatar name={viewer.name} color={viewer.avatar_color} className="size-5 text-[10px]" />
          {firstName(viewer.name)} is {viewer.typing ? 'typing…' : 'viewing'}
        </span>
      ))}
    </div>
  )
}
