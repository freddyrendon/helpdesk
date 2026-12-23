import { format } from 'date-fns'
import { ArrowLeft, Paperclip } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { MarkdownView } from '@/components/MarkdownView'
import { UserAvatar } from '@/components/UserAvatar'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { errorText } from '@/features/auth/session'
import { useReply, useTicket, type Attachment } from './api'
import { CsatForm } from './CsatForm'
import { FilePicker } from './FilePicker'
import { fileError, formatSize } from '@/lib/files'
import { Loading, LoadError, Page } from './states'
import { StatusPill } from './StatusPill'

export function PortalTicketPage() {
  const { slug = '', number = '' } = useParams()
  // Keyed so a draft never follows the visitor to another request.
  return <Thread key={number} slug={slug} number={Number(number)} />
}

function Thread({ slug, number }: { slug: string; number: number }) {
  const { data, error, refetch } = useTicket(slug, number)
  const back = (
    <Button asChild variant="link" size="sm" className="px-0">
      <Link to={`/o/${slug}/tickets`}>
        <ArrowLeft aria-hidden /> My requests
      </Link>
    </Button>
  )

  if (error && !data) {
    return (
      <LoadError
        error={error}
        retry={() => void refetch()}
        missing="Request not found"
        action={back}
      />
    )
  }
  if (!data) {
    return (
      <Page className="max-w-3xl">
        <Loading />
      </Page>
    )
  }

  const { ticket, messages } = data

  return (
    <Page className="max-w-3xl">
      <title>{`#${ticket.number} ${ticket.subject}`}</title>
      {back}
      <header className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight break-words">{ticket.subject}</h1>
          <StatusPill status={ticket.status} />
        </div>
        <p className="text-sm text-muted-foreground">
          {[
            `#${ticket.number}`,
            `opened ${format(new Date(ticket.created_at), 'MMM d, yyyy')}`,
            ticket.category?.name,
            ticket.assignee && `handled by ${ticket.assignee.name}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </header>
      <ol aria-label="Conversation" aria-live="polite" className="space-y-4">
        <Entry
          name={ticket.requester.name}
          color={ticket.requester.avatar_color}
          at={ticket.created_at}
          body={ticket.description}
        />
        {messages.map((message) => (
          <Entry
            key={message.id}
            name={message.author.name}
            color={message.author.avatar_color}
            at={message.created_at}
            body={message.body}
            staff={message.author.staff}
            attachments={message.attachments}
          />
        ))}
      </ol>
      <CsatForm slug={slug} ticket={ticket} />
      {ticket.status === 'closed' ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          This request is closed.{' '}
          <Link to={`/o/${slug}/tickets/new`} className="text-primary underline underline-offset-4">
            Submit a new one
          </Link>{' '}
          if you still need help.
        </p>
      ) : (
        <ReplyBox slug={slug} number={number} />
      )}
    </Page>
  )
}

function Entry({
  name,
  color,
  at,
  body,
  staff,
  attachments = [],
}: {
  name: string
  color: string | null
  at: string
  body: string
  staff?: boolean
  attachments?: Attachment[]
}) {
  return (
    <li className={`rounded-xl border p-4 ${staff ? 'bg-primary/5' : 'bg-card'}`}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <UserAvatar name={name} color={color} />
        <span className="font-medium">{name}</span>
        {staff && (
          <span className="rounded bg-primary/10 px-1.5 text-xs font-medium">Support</span>
        )}
        <time dateTime={at} className="text-muted-foreground">
          {format(new Date(at), 'MMM d, h:mm a')}
        </time>
      </div>
      <MarkdownView>{body}</MarkdownView>
      {attachments.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {attachments.map((file) => (
            <li key={file.id}>
              <a
                href={file.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-sm hover:border-primary"
              >
                <Paperclip aria-hidden className="size-3.5" />
                {file.filename}
                <span className="text-xs text-muted-foreground">{formatSize(file.byte_size)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

function ReplyBox({ slug, number }: { slug: string; number: number }) {
  const [body, setBody] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const reply = useReply(slug, number)
  const ready = body.trim() !== '' && !fileError(files) && !reply.isPending

  const send = () => {
    if (!ready) return
    reply.mutate(
      { body: body.trim(), files },
      {
        onSuccess: () => {
          setBody('')
          setFiles([])
        },
      },
    )
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        send()
      }}
    >
      <label className="block space-y-1.5 text-sm font-medium">
        Your reply
        <Textarea
          rows={4}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) send()
          }}
        />
      </label>
      <FilePicker files={files} onChange={setFiles} />
      {reply.isError && (
        <p role="alert" className="text-sm text-destructive">
          {errorText(reply.error)}
        </p>
      )}
      <Button type="submit" disabled={!ready}>
        {reply.isPending ? 'Sending…' : 'Send reply'}
      </Button>
    </form>
  )
}
