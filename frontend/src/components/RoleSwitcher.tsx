import { ChevronsUpDown, LogOut } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { UserAvatar } from '@/components/UserAvatar'
import { errorText, switchDemoRole, useEnterSession, useSignOut } from '@/features/auth/session'
import { useMe } from '@/features/auth/useMe'
import { PERSONAS } from '@/features/demo/personas'
import type { Role } from '@/lib/types'

/** The account menu. In a demo sandbox it also swaps between the four personas. */
export function RoleSwitcher() {
  const { me } = useMe()
  const switchRole = useEnterSession(switchDemoRole)
  const signOut = useSignOut()

  if (!me) return null

  const { user, organization } = me
  const label = `${organization.sandbox ? 'Switch role' : 'Account menu'} (${user.name}, ${user.role})`

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          className="h-9 gap-2 pl-1.5"
          aria-label={label}
          disabled={switchRole.isPending}
        >
          <UserAvatar name={user.name} color={user.avatar_color} className="size-6" />
          <span className="hidden text-left sm:inline">{user.name}</span>
          <span className="hidden rounded bg-muted px-1.5 text-xs text-muted-foreground capitalize md:inline">
            {user.role}
          </span>
          <ChevronsUpDown aria-hidden className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        {organization.sandbox && (
          <>
            <DropdownMenuLabel>View the demo as</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={user.role}
              onValueChange={(role) =>
                switchRole.mutate(role as Role, {
                  onError: (error) => toast.error(errorText(error)),
                })
              }
            >
              {PERSONAS.map((persona) => (
                <DropdownMenuRadioItem key={persona.role} value={persona.role} className="py-1.5">
                  <UserAvatar name={persona.name} color={persona.color} />
                  <span className="flex flex-col">
                    <span className="font-medium">{persona.name}</span>
                    <span className="text-xs text-muted-foreground">{persona.label}</span>
                  </span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem onSelect={() => signOut.mutate()}>
          <LogOut aria-hidden /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
