import { useId, type ComponentProps, type FormEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { errorText } from '@/features/auth/session'
import { Loading, LoadError } from '@/features/portal/states'
import { cn } from '@/lib/utils'

export function SectionHeader({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <title>{`${title} · Settings`}</title>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  )
}

/** Disables every control inside for viewers who may not change things. */
export function Editable({
  when,
  className,
  children,
}: {
  when: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <fieldset disabled={!when} className={cn('min-w-0 space-y-4', className)}>
      {children}
    </fieldset>
  )
}

/** A line for each supporting list (picker choices) that is loading or failed. */
export function PickerStatus({
  lists,
}: {
  lists: [name: string, query: { isPending: boolean; isError: boolean; refetch: () => unknown }][]
}) {
  return lists.map(([name, query]) =>
    query.isError ? (
      <p key={name} role="alert" className="text-sm text-destructive">
        {name} could not be loaded.{' '}
        <Button type="button" variant="link" size="xs" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </p>
    ) : query.isPending ? (
      <p key={name} role="status" className="text-sm text-muted-foreground">
        Loading {name.toLowerCase()}…
      </p>
    ) : null,
  )
}

interface QueryLike<T> {
  data: T | undefined
  error: unknown
  isError: boolean
  refetch: () => unknown
}

/** The loading and error states of one list; `children` gets the data. */
export function Loaded<T>({
  query,
  children,
}: {
  query: QueryLike<T>
  children: (data: T) => ReactNode
}) {
  // A failed refetch must not throw away a form being filled in.
  if (query.data !== undefined) return children(query.data)
  if (query.isError) {
    return <LoadError error={query.error} retry={() => void query.refetch()} missing="Not found" />
  }
  return <Loading />
}

export function ErrorMessage({ error, className }: { error: unknown; className?: string }) {
  if (!error) return null
  return (
    <p role="alert" className={cn('text-sm text-destructive', className)}>
      {typeof error === 'string' ? error : errorText(error)}
    </p>
  )
}

export function Field({
  label,
  hint,
  error,
  className,
  children,
}: {
  label: string
  hint?: string
  error?: string
  className?: string
  children: (props: {
    id: string
    'aria-describedby': string | undefined
    'aria-invalid': boolean
  }) => ReactNode
}) {
  const id = useId()
  const note = error ?? hint

  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children({
        id,
        'aria-describedby': note ? `${id}-note` : undefined,
        'aria-invalid': Boolean(error),
      })}
      {note && (
        <p
          id={`${id}-note`}
          className={cn('text-xs', error ? 'text-destructive' : 'text-muted-foreground')}
        >
          {note}
        </p>
      )}
    </div>
  )
}

export function NativeSelect({ className, ...props }: ComponentProps<'select'>) {
  return (
    <select
      className={cn(
        'h-8 rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive',
        className,
      )}
      {...props}
    />
  )
}

export function Check({ children, ...props }: ComponentProps<'input'> & { children: ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        className="size-4 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        {...props}
      />
      {children}
    </label>
  )
}

/** A dialog holding one form. Mount it only while open, so it starts fresh. */
export function FormDialog({
  title,
  description,
  submit,
  pending,
  error,
  onSubmit,
  onClose,
  children,
}: {
  title: string
  description?: string
  submit: string
  pending: boolean
  error: unknown
  onSubmit: () => void
  onClose: () => void
  children: ReactNode
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-md"
        {...(description ? {} : { 'aria-describedby': undefined })}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            onSubmit()
          }}
        >
          {children}
          <ErrorMessage error={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Asks before a destructive action. Mount it only while open. */
export function ConfirmDialog({
  title,
  description,
  confirm,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  title: string
  description: string
  confirm: string
  pending: boolean
  error: unknown
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <ErrorMessage error={error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={pending} onClick={onConfirm}>
            {confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function Pager({
  page,
  pages,
  onPage,
}: {
  page: number
  pages: number
  onPage: (page: number) => void
}) {
  if (pages <= 1) return null
  return (
    <nav aria-label="Pages" className="flex items-center justify-end gap-3 text-sm">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </Button>
      <span className="text-muted-foreground">
        Page {page} of {pages}
      </span>
      <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next
      </Button>
    </nav>
  )
}
