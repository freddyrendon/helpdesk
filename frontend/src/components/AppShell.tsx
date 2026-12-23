import { BarChart3, Bell, BookOpen, Inbox, Menu, Settings } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet } from 'react-router'
import { BrandMark } from '@/components/Brand'
import { CommandPalette, CommandPaletteButton } from '@/components/CommandPalette'
import { SkipLink } from '@/components/SkipLink'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { useMe } from '@/features/auth/useMe'
import { cn } from '@/lib/utils'

const NAV_ITEMS = [
  { to: '/app/tickets', label: 'Tickets', icon: Inbox },
  { to: '/app/dashboard', label: 'Dashboard', icon: BarChart3 },
  { to: '/app/kb', label: 'Knowledge base', icon: BookOpen },
  { to: '/app/admin', label: 'Admin', icon: Settings, settings: true },
]

function MainNav({ onNavigate }: { onNavigate?: () => void }) {
  const { can } = useMe()
  const items = NAV_ITEMS.filter((item) => !item.settings || can('view_settings'))

  return (
    <nav aria-label="Main" className="flex flex-col gap-1 px-2">
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-2 rounded-md px-3 py-2 text-sm text-sidebar-foreground outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring',
              isActive && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground',
            )
          }
        >
          <Icon aria-hidden className="size-4" />
          {label}
        </NavLink>
      ))}
    </nav>
  )
}

function Brand() {
  return (
    <div className="flex items-center gap-2 px-5 py-4 font-semibold">
      <BrandMark />
      Help Desk
    </div>
  )
}

function MobileNav() {
  const [open, setOpen] = useState(false)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open navigation">
          <Menu aria-hidden />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-64 bg-sidebar">
        <SheetHeader className="sr-only">
          <SheetTitle>Navigation</SheetTitle>
          <SheetDescription>Move between areas of the help desk.</SheetDescription>
        </SheetHeader>
        <Brand />
        <MainNav onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  )
}

export function AppShell({ roleSwitcher }: { roleSwitcher?: ReactNode }) {
  return (
    <div className="flex min-h-svh">
      <SkipLink />
      <CommandPalette />
      <aside className="hidden w-60 shrink-0 border-r bg-sidebar md:block">
        <Brand />
        <MainNav />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center gap-2 border-b px-4">
          <MobileNav />
          <div className="flex-1" />
          <CommandPaletteButton />
          <Button asChild variant="ghost" size="icon">
            <Link to="/app/notifications" aria-label="Notifications">
              <Bell aria-hidden />
            </Link>
          </Button>
          <ThemeToggle />
          {roleSwitcher}
        </header>
        <main id="main" tabIndex={-1} className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
