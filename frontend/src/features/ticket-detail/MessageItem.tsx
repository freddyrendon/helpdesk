import { Lock, Paperclip, Sparkles } from 'lucide-react'
import { MarkdownView } from '@/components/MarkdownView'
import { Badge } from '@/components/ui/badge'
import { UserAvatar } from '@/components/UserAvatar'
import { ago } from '@/lib/format'
import { useNow } from '@/lib/now'
import type { Attachment, Message } from '@/lib/types'
import { cn } from '@/lib/utils'
import { formatSize } from '@/lib/files'

const PREVIEWABLE = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']

function AttachmentLink({ attachment }: { attachment: Attachment }) {
  const { url, filename, byte_size, content_type } = attachment
  return (
    <li>
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="flex items-center gap-2 rounded-lg border bg-background px-2 py-1 text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
      >
        {PREVIEWABLE.includes(content_type) ? (
          <img src={url} alt="" className="size-8 rounded object-cover" />
        ) : (
          <Paperclip aria-hidden className="size-3.5" />
        )}
        <span className="max-w-48 truncate">{filename}</span>
        <span className="text-muted-foreground">{formatSize(byte_size)}</span>
      </a>
    </li>
  )
}

export function MessageItem({ message }: { message: Omit<Message, 'id'> }) {
  const now = useNow()
  const { author, internal, created_at } = message

  return (
    <article
      aria-label={`${internal ? 'Internal note' : 'Message'} from ${author.name}`}
      className={cn(
        'rounded-lg border p-3 text-sm',
        internal && 'border-amber-500/40 bg-amber-500/10',
        !internal && author.staff && 'bg-muted/40',
      )}
    >
      <header className="mb-2 flex flex-wrap items-center gap-2">
        <UserAvatar name={author.name} color={author.avatar_color} className="size-6 text-[10px]" />
        <span className="font-medium">{author.name}</span>
        {internal && (
          <Badge variant="outline" className="border-amber-500/50 text-amber-700 dark:text-amber-400">
            <Lock aria-hidden />
            Internal note
          </Badge>
        )}
        {message.ai_generated && (
          <Badge variant="outline">
            <Sparkles aria-hidden />
            AI drafted
          </Badge>
        )}
        <time
          dateTime={created_at}
          title={new Date(created_at).toLocaleString()}
          className="ml-auto text-xs text-muted-foreground"
        >
          {ago(created_at, now)}
        </time>
      </header>
      <MarkdownView>{message.body}</MarkdownView>
      {message.attachments.length > 0 && (
        <ul aria-label="Attachments" className="mt-2 flex flex-wrap gap-2">
          {message.attachments.map((attachment) => (
            <AttachmentLink key={attachment.id} attachment={attachment} />
          ))}
        </ul>
      )}
    </article>
  )
}
