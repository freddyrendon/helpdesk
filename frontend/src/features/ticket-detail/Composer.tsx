import { ChevronDown, Lock, MessageSquareText, Paperclip, X } from 'lucide-react'
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
} from 'react'
import { toast } from 'sonner'
import { MarkdownEditor } from '@/components/MarkdownEditor'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { errorText } from '@/features/auth/session'
import { useMe } from '@/features/auth/useMe'
import { useUsers } from '@/features/tickets/api'
import { isMac } from '@/lib/shortcuts'
import type { TicketDetail, TicketStatus } from '@/lib/types'
import { cn } from '@/lib/utils'
import { AiActions } from './AiActions'
import {
  renderCannedResponse,
  useCanUpdate,
  useCannedResponses,
  useSendMessage,
} from './api'
import { fileError, formatSize } from '@/lib/files'
import { SuggestionList, type Source, type Suggestion } from './SuggestionList'
import { tokenAt, type Token } from './suggestions'

export type Mode = 'reply' | 'note'

export interface ComposerHandle {
  /** Shows that tab and puts the caret in it. */
  focus: (mode: Mode) => void
}

interface Draft {
  body: string
  files: File[]
  /** The suggestion this draft started as. */
  suggestion?: string
}

const EMPTY: Draft = { body: '', files: [] }
const STATUSES: [TicketStatus, string][] = [
  ['open', 'Open'],
  ['pending', 'Pending'],
  ['on_hold', 'On hold'],
  ['solved', 'Solved'],
  ['closed', 'Closed'],
]

interface ComposerProps {
  ticket: TicketDetail
  onTyping: () => void
  ref?: Ref<ComposerHandle>
}

export function Composer({ ticket, onTyping, ref }: ComposerProps) {
  const [mode, setMode] = useState<Mode>('reply')
  // Each tab keeps its own draft, so a note can never go out as a reply.
  const [drafts, setDrafts] = useState({ reply: EMPTY, note: EMPTY })
  const [error, setError] = useState<string>()
  const [token, setToken] = useState<Token | null>(null)
  const [active, setActive] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [preview, setPreview] = useState(false)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [focusRequest, setFocusRequest] = useState(0)
  const draft = drafts[mode]
  const send = useSendMessage(ticket.number)
  const canUpdate = useCanUpdate(ticket)
  const { me } = useMe()
  const canned = useCannedResponses(token?.trigger === '#')
  const staff = useUsers('staff', token?.trigger === '@' && mode === 'note')

  const update = (target: Mode, change: (draft: Draft) => Partial<Draft>) =>
    setDrafts((all) => ({ ...all, [target]: { ...all[target], ...change(all[target]) } }))

  const switchTo = (next: Mode) => {
    setMode(next)
    setToken(null)
    setError(undefined)
  }
  const write = () => {
    setPreview(false)
    setFocusRequest((count) => count + 1)
  }
  useImperativeHandle(ref, () => ({
    focus: (next) => {
      switchTo(next)
      write()
    },
  }))
  useEffect(() => {
    if (focusRequest) textarea.current?.focus()
  }, [focusRequest])

  // `@` only means something in a note.
  const trigger = token?.trigger === '#' || mode === 'note' ? token?.trigger : undefined
  const query = token?.query.toLowerCase() ?? ''
  const source: Source | undefined =
    trigger === '#'
      ? {
          name: 'Canned responses',
          empty: 'No canned responses',
          isLoading: canned.isLoading,
          isError: canned.isError && !canned.data,
          retry: () => void canned.refetch(),
        }
      : trigger === '@'
        ? {
            name: 'Teammates',
            empty: 'No matching teammates',
            isLoading: staff.isLoading,
            isError: staff.isError && !staff.data,
            retry: () => void staff.refetch(),
          }
        : undefined
  const options: Suggestion[] =
    trigger === '#'
      ? (canned.data ?? [])
          .filter((each) => each.title.toLowerCase().includes(query))
          .map((each) => ({ id: each.id, title: each.title, detail: each.body }))
      : trigger === '@'
        ? (staff.data ?? [])
            .filter((user) => user.id !== me?.user.id)
            .filter((user) => `${user.name} ${user.handle}`.toLowerCase().includes(query))
            .map((user) => ({ id: user.id, title: user.name, detail: `@${user.handle}` }))
        : []
  const open = options.length > 0

  const replace = (target: Mode, found: Token, text: string) =>
    update(target, ({ body }) => {
      const typed = `${found.trigger}${found.query}`
      // The draft may have moved on while the response was being rendered.
      const intact = body.slice(found.start, found.end) === typed
      return {
        body: intact
          ? body.slice(0, found.start) + text + body.slice(found.end)
          : `${body}${text}`,
      }
    })

  const choose = async (option: Suggestion) => {
    const found = token!
    const target = mode
    setToken(null)
    textarea.current?.focus()
    if (found.trigger === '@') return replace(target, found, `${option.detail} `)
    try {
      const { body } = await renderCannedResponse(option.id, ticket.number)
      replace(target, found, body)
    } catch (failure) {
      toast.error(errorText(failure))
    }
  }

  const type = (value: string, caret: number) => {
    update(mode, () => ({ body: value }))
    setToken(tokenAt(value, caret))
    setActive(0)
    if (value) onTyping()
  }

  const addFiles = (added: File[]) => {
    const files = [...draft.files, ...added]
    const problem = fileError(files)
    setError(problem ?? undefined)
    if (!problem) update(mode, () => ({ files }))
  }

  const insertTrigger = () => {
    const body = draft.body && !/\s$/.test(draft.body) ? `${draft.body} #` : `${draft.body}#`
    update(mode, () => ({ body }))
    setToken(tokenAt(body, body.length))
    setActive(0)
    write()
  }

  const submit = (status?: TicketStatus) => {
    if (send.isPending) return
    if (!draft.body.trim()) return setError('Write a message first')
    const sent = mode
    setError(undefined)
    setToken(null)
    send.mutate(
      {
        body: draft.body,
        files: draft.files,
        internal: sent === 'note',
        status,
        // Only an untouched suggestion counts as the assistant's.
        ai_generated: draft.suggestion !== undefined && draft.body === draft.suggestion,
      },
      {
        onSuccess: () => update(sent, () => ({ ...EMPTY, suggestion: undefined })),
        onError: (failure) => setError(errorText(failure)),
      },
    )
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const mod = isMac() ? event.metaKey : event.ctrlKey
    if (mod && event.key === 'Enter') {
      event.preventDefault()
      return submit()
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      // First out of the list, then out of the field; Esc again leaves the page.
      return source ? setToken(null) : event.currentTarget.blur()
    }
    if (!open) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : options.length - 1
      setActive((index) => (index + step) % options.length)
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault()
      void choose(options[Math.min(active, options.length - 1)])
    }
  }

  const label = mode === 'note' ? 'Internal note' : 'Public reply'

  return (
    <Tabs value={mode} onValueChange={(value) => switchTo(value as Mode)}>
      <div
        className={cn(
          'space-y-2 rounded-lg border p-3',
          mode === 'note' && 'border-amber-500/50 bg-amber-500/10',
          dragging && 'ring-2 ring-ring',
        )}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false)
        }}
        onDrop={(event) => {
          // Dragged text still drops into the field as usual.
          if (!event.dataTransfer.types.includes('Files')) return
          event.preventDefault()
          setDragging(false)
          addFiles([...event.dataTransfer.files])
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <TabsList aria-label="Kind of message">
            <TabsTrigger value="reply">Public reply</TabsTrigger>
            <TabsTrigger value="note">
              <Lock aria-hidden />
              Internal note
            </TabsTrigger>
          </TabsList>
          <AiActions
            number={ticket.number}
            onSuggestion={(suggestion) => {
              switchTo('reply')
              // Added below anything already written, never over it.
              update('reply', ({ body }) =>
                body.trim()
                  ? { body: `${body}\n\n${suggestion}`, suggestion: undefined }
                  : { body: suggestion, suggestion },
              )
              write()
            }}
          />
        </div>
        <TabsContent value={mode} className="space-y-2">
          <MarkdownEditor
            ref={textarea}
            label={label}
            value={draft.body}
            preview={preview}
            onPreviewChange={setPreview}
            readOnly={send.isPending}
            placeholder={
              mode === 'note'
                ? 'Only your team sees this. @ mentions a teammate, # inserts a canned response.'
                : 'Reply to the requester. # inserts a canned response.'
            }
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={open ? 'composer-suggestions' : undefined}
            aria-activedescendant={open ? `suggestion-${options[active]?.id}` : undefined}
            onChange={(event) => type(event.target.value, event.target.selectionStart)}
            onKeyDown={onKeyDown}
            onBlur={(event) => {
              // Tabbing into the popup (to retry) keeps it open.
              if (!popup.current?.contains(event.relatedTarget)) setToken(null)
            }}
          >
            {source && (
              <SuggestionList
                ref={popup}
                source={source}
                options={options}
                active={active}
                onChoose={(option) => void choose(option)}
                onClose={() => setToken(null)}
                onLeave={() => setToken(null)}
                field={() => textarea.current}
              />
            )}
          </MarkdownEditor>
        </TabsContent>

        {draft.files.length > 0 && (
          <ul aria-label="Files to send" className="flex flex-wrap gap-2">
            {draft.files.map((file, index) => (
              <li
                key={`${file.name}-${index}`}
                className="flex items-center gap-1 rounded-lg border bg-background py-0.5 pr-0.5 pl-2 text-xs"
              >
                <span className="max-w-40 truncate">{file.name}</span>
                <span className="text-muted-foreground">{formatSize(file.size)}</span>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => update(mode, ({ files }) => ({ files: files.filter((_, i) => i !== index) }))}
                >
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInput}
            type="file"
            multiple
            aria-label="Attach files"
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => {
              addFiles([...(event.target.files ?? [])])
              event.target.value = ''
            }}
          />
          <Button variant="ghost" size="sm" onClick={() => fileInput.current?.click()}>
            <Paperclip aria-hidden />
            Attach
          </Button>
          <Button variant="ghost" size="sm" onClick={insertTrigger}>
            <MessageSquareText aria-hidden />
            Canned response
          </Button>
          <span className="ml-auto text-xs text-muted-foreground max-sm:hidden">
            {isMac() ? '⌘' : 'Ctrl'} + Enter to send
          </span>
          <div className="flex max-sm:ml-auto">
            <Button size="sm" className="rounded-r-none" disabled={send.isPending} onClick={() => submit()}>
              {send.isPending ? 'Sending…' : mode === 'note' ? 'Add note' : 'Send'}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="icon-sm"
                  className="rounded-l-none border-l border-l-primary-foreground/30"
                  aria-label="Send and set status"
                  disabled={send.isPending || !canUpdate}
                >
                  <ChevronDown aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" aria-label="Send and set status">
                {STATUSES.map(([status, text]) => (
                  <DropdownMenuItem key={status} onSelect={() => submit(status)}>
                    {text}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
    </Tabs>
  )
}
