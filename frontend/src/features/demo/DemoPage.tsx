import { ArrowRight, BookOpenText, Loader2 } from 'lucide-react'
import { Link } from 'react-router'
import { BrandMark } from '@/components/Brand'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { UserAvatar } from '@/components/UserAvatar'
import { errorText, startDemo, useConfig, useEnterSession } from '@/features/auth/session'
import { PERSONAS } from './personas'

const GITHUB_URL = 'https://github.com/freddyrendon/helpdesk'

const HIGHLIGHTS = [
  'Multi-tenant, role-based access',
  'SLA timers on business hours',
  'Live updates over WebSockets',
  'Customer portal and knowledge base',
]

export function DemoPage() {
  const { data: config } = useConfig()
  const demo = useEnterSession(startDemo)

  return (
    <div className="relative flex min-h-svh flex-col overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[32rem] bg-[radial-gradient(60%_60%_at_50%_0%,color-mix(in_oklch,var(--primary)_18%,transparent),transparent)]"
      />
      <header className="relative mx-auto flex w-full max-w-6xl items-center gap-2 px-6 py-4">
        <span className="flex flex-1 items-center gap-2 font-semibold">
          <BrandMark />
          Help Desk
        </span>
        <Button asChild variant="ghost" size="sm">
          <Link to="/login">Log in</Link>
        </Button>
        {config?.signups_enabled !== false && (
          <Button asChild variant="outline" size="sm">
            <Link to="/signup">Sign up</Link>
          </Button>
        )}
        <ThemeToggle />
      </header>

      <main className="relative mx-auto w-full max-w-6xl flex-1 px-6 pt-10 pb-16 sm:pt-20">
        <p className="text-sm font-medium text-primary">Live demo</p>
        <h1 className="mt-3 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
          Every side of a support desk, one click away
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-pretty text-muted-foreground">
          Pick a seat. You get a private copy of Acme Cloud’s help desk, full of sample tickets,
          and you can switch seats at any time.
        </p>

        {config?.demo_enabled === false ? (
          <p className="mt-12 rounded-xl border border-dashed p-6 text-muted-foreground">
            The demo is turned off on this server. Log in or sign up instead.
          </p>
        ) : (
          <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PERSONAS.map((persona) => {
              const starting = demo.isPending && demo.variables === persona.role
              return (
                <li key={persona.role}>
                  <button
                    type="button"
                    disabled={demo.isPending}
                    onClick={() => demo.mutate(persona.role)}
                    className="group flex h-full w-full flex-col items-start gap-4 rounded-xl border bg-card p-5 text-left shadow-xs transition outline-none hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-lg focus-visible:ring-3 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60 motion-reduce:hover:translate-y-0"
                  >
                    <span className="flex items-center gap-3">
                      <UserAvatar
                        name={persona.name}
                        color={persona.color}
                        className="size-10 text-sm"
                      />
                      <span className="flex flex-col">
                        <span className="font-semibold">{persona.label}</span>
                        <span className="text-sm text-muted-foreground">{persona.name}</span>
                      </span>
                    </span>
                    <span className="flex-1 text-sm text-pretty text-muted-foreground">
                      {persona.blurb}
                    </span>
                    <span className="flex items-center gap-1.5 text-sm font-medium text-primary">
                      {starting ? (
                        <>
                          <Loader2 aria-hidden className="size-4 animate-spin" />
                          Setting up your desk…
                        </>
                      ) : (
                        <>
                          Enter as {persona.label.toLowerCase()}
                          <ArrowRight
                            aria-hidden
                            className="size-4 transition group-hover:translate-x-0.5"
                          />
                        </>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        {demo.isError && (
          <p role="alert" className="mt-4 text-sm text-destructive">
            {errorText(demo.error)}
          </p>
        )}
        <p className="mt-4 text-sm text-muted-foreground">
          The first load may take ~30s on the free tier.
        </p>

        <ul className="mt-14 flex flex-wrap gap-2 border-t pt-8">
          {HIGHLIGHTS.map((highlight) => (
            <li key={highlight} className="rounded-full border bg-card px-3 py-1 text-sm">
              {highlight}
            </li>
          ))}
        </ul>
      </main>

      <footer className="relative mx-auto flex w-full max-w-6xl flex-wrap gap-x-6 gap-y-2 px-6 py-6 text-sm text-muted-foreground">
        <a href={GITHUB_URL} className="flex items-center gap-1.5 hover:text-foreground">
          Source on GitHub
        </a>
        {/* Served by Rails, not the SPA. */}
        <a href="/api-docs" className="flex items-center gap-1.5 hover:text-foreground">
          <BookOpenText aria-hidden className="size-4" />
          API docs
        </a>
      </footer>
    </div>
  )
}
