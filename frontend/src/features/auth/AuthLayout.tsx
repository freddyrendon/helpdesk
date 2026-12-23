import type { ComponentProps, ReactNode } from 'react'
import { Link } from 'react-router'
import { BrandMark } from '@/components/Brand'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Input } from '@/components/ui/input'

export function AuthLayout({
  title,
  intro,
  footer,
  children,
}: {
  title: string
  intro: string
  footer: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex min-h-svh flex-col bg-muted/40">
      <header className="flex items-center justify-between px-6 py-4">
        <Link to="/demo" className="flex items-center gap-2 font-semibold">
          <BrandMark />
          Help Desk
        </Link>
        <ThemeToggle />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-16">
        <div className="w-full max-w-sm">
          <div className="rounded-xl border bg-card p-6 shadow-sm">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{intro}</p>
            {children}
          </div>
          <div className="mt-4 space-y-1 text-center text-sm text-muted-foreground">{footer}</div>
        </div>
      </main>
    </div>
  )
}

export function Field({
  label,
  error,
  ...props
}: ComponentProps<typeof Input> & { label: string; error?: string }) {
  const id = `field-${props.name}`

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Input
        id={id}
        className="h-9"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        {...props}
      />
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
