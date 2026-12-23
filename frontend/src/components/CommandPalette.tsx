import { useEffect } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@/components/ui/command'
import {
  errorText,
  switchDemoRole,
  useEnterSession,
  useSignOut,
} from '@/features/auth/session'
import { useMe } from '@/features/auth/useMe'
import { PERSONAS } from '@/features/demo/personas'
import {
  setPaletteOpen,
  togglePalette,
  useCommands,
  usePaletteOpen,
  type Command as PaletteCommand,
} from '@/lib/commands'
import { isMac, useShortcut } from '@/lib/shortcuts'
import { useTheme } from '@/lib/theme'
import type { Me } from '@/lib/types'

function destinations(me: Me): [label: string, path: string][] {
  if (me.user.role === 'customer') {
    const base = `/o/${me.organization.slug}`
    return [
      ['Go to help center', base],
      ['Go to knowledge base', `${base}/kb`],
      ['Submit a ticket', `${base}/tickets/new`],
    ]
  }
  return [
    ['Go to tickets', '/app/tickets'],
    ['Go to dashboard', '/app/dashboard'],
    ['Go to knowledge base', '/app/kb'],
    ...(me.abilities.view_settings ? [['Go to admin', '/app/admin'] as [string, string]] : []),
    ['Go to notifications', '/app/notifications'],
  ]
}

/** ⌘K / Ctrl K. Rendered once by each shell, for signed-in visitors. */
export function CommandPalette() {
  const { me } = useMe()
  const open = usePaletteOpen()
  const registered = useCommands()
  const navigate = useNavigate()
  const switchRole = useEnterSession(switchDemoRole)
  const signOut = useSignOut()
  const { setTheme } = useTheme()

  useShortcut('mod+k', togglePalette, { enabled: Boolean(me), allowInInputs: true })
  useEffect(() => () => setPaletteOpen(false), [])

  if (!me) return null

  const item = ({ id, label, shortcut, run }: PaletteCommand) => (
    <CommandItem
      key={id}
      value={`${label} ${id}`}
      onSelect={() => {
        setPaletteOpen(false)
        run()
      }}
    >
      {label}
      {shortcut && <CommandShortcut>{shortcut}</CommandShortcut>}
    </CommandItem>
  )

  return (
    <CommandDialog open={open} onOpenChange={setPaletteOpen} className="sm:max-w-lg">
      {/* Vim bindings would take Ctrl+K, which has to close the palette. */}
      <Command vimBindings={false}>
        <CommandInput placeholder="Type a command or search…" />
        <CommandList>
          <CommandEmpty>No matching commands.</CommandEmpty>
          {registered.length > 0 && (
            <CommandGroup heading="Actions">{registered.map(item)}</CommandGroup>
          )}
          <CommandGroup heading="Navigate">
            {destinations(me).map(([label, path]) =>
              item({ id: path, label, run: () => void navigate(path) }),
            )}
          </CommandGroup>
          {me.organization.sandbox && (
            <CommandGroup heading="Demo personas">
              {PERSONAS.filter((persona) => persona.role !== me.user.role).map((persona) =>
                item({
                  id: `persona-${persona.role}`,
                  label: `View as ${persona.name} (${persona.label})`,
                  run: () =>
                    switchRole.mutate(persona.role, {
                      onError: (error) => toast.error(errorText(error)),
                    }),
                }),
              )}
            </CommandGroup>
          )}
          <CommandGroup heading="General">
            {item({ id: 'theme-light', label: 'Use light theme', run: () => setTheme('light') })}
            {item({ id: 'theme-dark', label: 'Use dark theme', run: () => setTheme('dark') })}
            {item({ id: 'sign-out', label: 'Sign out', run: () => signOut.mutate() })}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  )
}

/** The header's visible way into the palette. */
export function CommandPaletteButton() {
  const { me } = useMe()
  if (!me) return null

  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label="Open command palette"
      onClick={() => setPaletteOpen(true)}
    >
      <kbd className="rounded border bg-muted px-1.5 py-0.5 font-sans text-xs text-muted-foreground">
        {isMac() ? '⌘K' : 'Ctrl K'}
      </kbd>
    </Button>
  )
}
