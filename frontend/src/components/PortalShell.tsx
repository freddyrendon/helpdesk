import { LifeBuoy } from 'lucide-react'
import { Link, NavLink, Outlet, useParams } from 'react-router'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** "acme-demo" -> "Acme Demo". Stands in until the portal API supplies name and brand color. */
function nameFromSlug(slug: string) {
  return slug
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

export function PortalShell() {
  const { slug = '' } = useParams()
  const base = `/o/${slug}`

  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b px-4 py-3">
        <Link to={base} className="flex items-center gap-2 font-semibold">
          <LifeBuoy aria-hidden className="size-5" />
          {nameFromSlug(slug)}
        </Link>
        <nav aria-label="Portal" className="flex flex-1 items-center gap-4 text-sm">
          <NavLink
            to={`${base}/kb`}
            className={({ isActive }) =>
              cn('text-muted-foreground hover:text-foreground', isActive && 'text-foreground')
            }
          >
            Knowledge base
          </NavLink>
        </nav>
        <Button asChild size="sm">
          <Link to={`${base}/tickets/new`}>Submit a ticket</Link>
        </Button>
        <ThemeToggle />
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  )
}
