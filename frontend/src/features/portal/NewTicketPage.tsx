import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2 } from 'lucide-react'
import { useId, useState, type ComponentProps, type ReactNode } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { errorText } from '@/features/auth/session'
import { ArticleSuggestions } from '@/features/kb/ArticleSuggestions'
import { CUSTOMER_PRIORITIES, useCategories, useCreateTicket } from './api'
import { FilePicker } from './FilePicker'
import { fileError } from '@/lib/files'
import { Page } from './states'

const schema = z.object({
  subject: z.string().trim().min(1, 'Enter a subject'),
  category_id: z.string(),
  priority: z.enum(CUSTOMER_PRIORITIES),
  description: z.string().trim().min(1, 'Enter a description'),
})
type Values = z.infer<typeof schema>

export function NewTicketPage() {
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const categories = useCategories(slug)
  const [files, setFiles] = useState<File[]>([])
  const [uploading, setUploading] = useState(false)
  const create = useCreateTicket(slug, () => setUploading(true))
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { subject: '', category_id: '', priority: 'normal', description: '' },
  })
  const subject = useWatch({ control, name: 'subject' })
  // Stays busy through the redirect, so the request cannot be sent twice.
  const busy = create.isPending || create.isSuccess

  const submit = handleSubmit(({ category_id, ...values }) => {
    if (fileError(files)) return
    create.mutate(
      { ticket: { ...values, ...(category_id && { category_id: Number(category_id) }) }, files },
      {
        onSuccess: ({ number, uploadError }) => {
          if (uploadError) {
            toast.error(
              `Your request was created, but the files were not uploaded: ${errorText(uploadError)}`,
            )
          } else {
            toast.success('Request sent')
          }
          void navigate(`/o/${slug}/tickets/${number}`)
        },
      },
    )
  })

  return (
    <Page className="max-w-2xl">
      <title>Submit a request</title>
      <h1 className="text-2xl font-semibold tracking-tight">Submit a request</h1>
      <form noValidate className="space-y-5" onSubmit={submit}>
        <Labelled label="Subject" error={errors.subject?.message}>
          {(props) => <Input {...props} {...register('subject')} />}
        </Labelled>
        <ArticleSuggestions slug={slug} text={subject} />
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Labelled label="Category">
              {(props) => (
                <NativeSelect
                  {...props}
                  aria-busy={categories.isFetching}
                  {...register('category_id')}
                >
                  <option value="">
                    {categories.isLoading ? 'Loading categories…' : 'No category'}
                  </option>
                  {categories.data?.categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Labelled>
            {categories.isError && (
              <p role="alert" className="text-sm text-destructive">
                Categories could not be loaded.{' '}
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  onClick={() => void categories.refetch()}
                >
                  Retry
                </Button>
              </p>
            )}
          </div>
          <Labelled label="Priority">
            {(props) => (
              <NativeSelect {...props} {...register('priority')}>
                {CUSTOMER_PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {priority.charAt(0).toUpperCase() + priority.slice(1)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Labelled>
        </div>
        <Labelled label="Description" error={errors.description?.message}>
          {(props) => <Textarea {...props} rows={6} {...register('description')} />}
        </Labelled>
        <FilePicker files={files} onChange={setFiles} />
        {create.isError && (
          <p role="alert" className="text-sm text-destructive">
            {errorText(create.error)}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" disabled={busy}>
            Submit request
          </Button>
          {busy && (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 aria-hidden className="size-4 animate-spin" />
              {uploading ? 'Uploading attachments…' : 'Sending your request…'}
            </p>
          )}
        </div>
      </form>
    </Page>
  )
}

function Labelled({
  label,
  error,
  children,
}: {
  label: string
  error?: string
  children: (props: {
    id: string
    'aria-invalid': boolean
    'aria-describedby'?: string
  }) => ReactNode
}) {
  const id = useId()

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children({
        id,
        'aria-invalid': Boolean(error),
        'aria-describedby': error ? `${id}-error` : undefined,
      })}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

const NativeSelect = (props: ComponentProps<'select'>) => (
  <select
    className="h-8 w-full rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
    {...props}
  />
)
