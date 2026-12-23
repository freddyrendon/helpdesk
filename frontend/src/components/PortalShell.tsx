import { Suspense } from 'react'
import { Link, NavLink, Outlet, useParams } from 'react-router'
import { BrandMark } from '@/components/Brand'
import { CommandPalette, CommandPaletteButton } from '@/components/CommandPalette'
import { RoleSwitcher } from '@/components/RoleSwitcher'
import { SkipLink } from '@/components/SkipLink'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { useMe } from '@/features/auth/useMe'
import { usePortalHome } from '@/features/kb/api'
import { brandStyle } from '@/features/portal/brand'
import { Loading, Page } from '@/features/portal/states'
import { cn } from '@/lib/utils'

/** "acme-demo" -> "Acme Demo". For visitors whose account does not name this organization. */
function nameFromSlug(slug: string) {
  return slug
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

export function PortalShell() {
  const { slug = '' } = useParams()
  const { me } = useMe()
  const base = `/o/${slug}`
  const organization = usePortalHome(slug).data?.organization
  const own = me?.organization.slug === slug ? me.organization : undefined
  const name = organization?.name ?? own?.name ?? nameFromSlug(slug)
  const style = brandStyle(organization?.brand_color ?? own?.brand_color)
  const navClass = ({ isActive }: { isActive: boolean }) =>
    cn('text-muted-foreground hover:text-foreground', isActive && 'text-foreground')

  return (
    <div className="portal-brand flex min-h-svh flex-col" style={style}>
      <SkipLink />
      <CommandPalette />
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b px-4 py-3">
        <Link to={base} className="flex items-center gap-2 font-semibold">
          <BrandMark />
          {name}
        </Link>
        <nav aria-label="Portal" className="flex flex-1 items-center gap-4 text-sm">
          <NavLink to={`${base}/kb`} className={navClass}>
            Knowledge base
          </NavLink>
          {own && me?.user.role === 'customer' && (
            <NavLink to={`${base}/tickets`} end className={navClass}>
              My requests
            </NavLink>
          )}
        </nav>
        <div className="flex items-center gap-2">
          <Button asChild size="sm">
            <Link to={`${base}/tickets/new`}>Submit a request</Link>
          </Button>
          <CommandPaletteButton />
          <ThemeToggle />
          <RoleSwitcher />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex-1">
        <Suspense
          fallback={
            <Page>
              <Loading />
            </Page>
          }
        >
          <Outlet key={me?.user.id ?? 'anonymous'} />
        </Suspense>
      </main>
    </div>
  )
}
