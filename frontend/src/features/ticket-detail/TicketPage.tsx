import { AlertTriangle, ArrowLeft, PanelRight, SearchX } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { PriorityBadge } from '@/components/PriorityBadge'
import { SlaBadge } from '@/components/SlaBadge'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { ApiError } from '@/lib/api'
import { usePaletteOpen } from '@/lib/commands'
import { useMediaQuery } from '@/lib/media'
import { useShortcut } from '@/lib/shortcuts'
import type { TicketDetail } from '@/lib/types'
import { useTicket, useTicketStream } from './api'
import { Composer, type ComposerHandle, type Mode } from './Composer'
import { PresenceBar } from './PresenceBar'
import { PropertiesPanel } from './PropertiesPanel'
import { Thread } from './Thread'
import { TicketSkeleton } from './TicketSkeleton'

/** Back to the queue as it was left, or to the whole queue if we did not come from it. */
function useBackToQueue() {
  const navigate = useNavigate()
  const fromQueue = Boolean((useLocation().state as { fromQueue?: boolean } | null)?.fromQueue)
  return () => void (fromQueue ? navigate(-1) : navigate('/app/tickets'))
}

function Workspace({ ticket, onBack }: { ticket: TicketDetail; onBack: () => void }) {
  const { viewers, typing } = useTicketStream(ticket.number)
  const composer = useRef<ComposerHandle>(null)
  const narrow = useMediaQuery('(max-width: 1023px)')
  const [panelOpen, setPanelOpen] = useState(false)
  const paletteOpen = usePaletteOpen()

  const enabled = !paletteOpen && !panelOpen
  const write = (event: KeyboardEvent, mode: Mode) => {
    if (event.target instanceof Element && event.target.closest('[role="menu"], [role="dialog"]')) return
    event.preventDefault()
    composer.current?.focus(mode)
  }
  useShortcut('r', (event) => write(event, 'reply'), { enabled })
  useShortcut('n', (event) => write(event, 'note'), { enabled })

  return (
    <div className="flex flex-col lg:flex-row">
      <div className="min-w-0 flex-1 space-y-3 p-4">
        <header className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onBack}>
              <ArrowLeft aria-hidden />
              Back to tickets
            </Button>
            <div className="flex-1" />
            <PresenceBar viewers={viewers} />
            {narrow && (
              <Sheet open={panelOpen} onOpenChange={setPanelOpen}>
                <SheetTrigger asChild>
                  <Button variant="outline" size="sm">
                    <PanelRight aria-hidden />
                    Details
                  </Button>
                </SheetTrigger>
                <SheetContent className="overflow-y-auto">
                  <SheetHeader>
                    <SheetTitle>Ticket details</SheetTitle>
                    <SheetDescription className="sr-only">
                      Properties, requester and rating.
                    </SheetDescription>
                  </SheetHeader>
                  <div className="px-4 pb-4">
                    <PropertiesPanel ticket={ticket} />
                  </div>
                </SheetContent>
              </Sheet>
            )}
          </div>
          <h1 className="text-xl font-semibold tracking-tight break-words">
            <span className="mr-2 text-muted-foreground tabular-nums">#{ticket.number}</span>
            {ticket.subject}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={ticket.status} />
            <PriorityBadge priority={ticket.priority} />
            <SlaBadge ticket={ticket} />
          </div>
        </header>
        <Thread ticket={ticket} />
        <Composer ref={composer} ticket={ticket} onTyping={typing} />
      </div>
      {!narrow && (
        <aside aria-label="Ticket details" className="w-80 shrink-0 border-l p-4">
          <PropertiesPanel ticket={ticket} />
        </aside>
      )}
    </div>
  )
}

function Ticket({ number }: { number: number }) {
  const ticket = useTicket(number)
  const back = useBackToQueue()
  const paletteOpen = usePaletteOpen()

  useShortcut(
    'Escape',
    (event) => {
      // Menus and dialogs close themselves with it.
      if (event.target instanceof Element && event.target.closest('[role="menu"], [role="dialog"]')) return
      back()
    },
    { enabled: !paletteOpen },
  )

  const missing = ticket.error instanceof ApiError && ticket.error.status === 404
  if (missing || Number.isNaN(number)) {
    return (
      <div className="p-4">
        <EmptyState
          icon={SearchX}
          title="Ticket not found"
          description="It may not exist, or you may not have access to it."
          action={
            <Button asChild variant="outline">
              <Link to="/app/tickets">Show all tickets</Link>
            </Button>
          }
        />
      </div>
    )
  }
  if (!ticket.data) {
    if (!ticket.isError) return <TicketSkeleton />
    return (
      <div role="alert" className="p-4">
        <EmptyState
          icon={AlertTriangle}
          title="The ticket could not be loaded"
          action={<Button onClick={() => void ticket.refetch()}>Try again</Button>}
        />
      </div>
    )
  }
  return <Workspace ticket={ticket.data} onBack={back} />
}

export default function TicketPage() {
  const number = Number(useParams().number)
  // A fresh page for each ticket: drafts and presence never carry over.
  return <Ticket key={number} number={number} />
}
