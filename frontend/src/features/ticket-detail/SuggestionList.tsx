import type { KeyboardEvent, Ref } from 'react'
import { Button } from '@/components/ui/button'

export interface Suggestion {
  id: number
  title: string
  detail: string
}

/** Where the suggestions come from, as far as the popup needs to know. */
export interface Source {
  name: string
  /** Said when nothing matches. */
  empty: string
  isLoading: boolean
  isError: boolean
  retry: () => void
}

interface SuggestionListProps {
  source: Source
  options: Suggestion[]
  active: number
  onChoose: (option: Suggestion) => void
  onClose: () => void
  /** Focus left the popup for somewhere other than the field. */
  onLeave: () => void
  field: () => HTMLTextAreaElement | null
  ref?: Ref<HTMLDivElement>
}

export function SuggestionList(props: SuggestionListProps) {
  const { source, options, active, onChoose, onClose, onLeave, field, ref } = props

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    // Closes the popup only, not the page.
    event.preventDefault()
    onClose()
    field()?.focus()
  }

  const content = () => {
    if (source.isError) {
      return (
        <div role="alert" className="flex items-center justify-between gap-2 px-2 py-1">
          {source.name} could not be loaded
          <Button
            variant="outline"
            size="xs"
            onClick={() => {
              field()?.focus()
              source.retry()
            }}
          >
            Retry
          </Button>
        </div>
      )
    }
    if (source.isLoading || !options.length) {
      return (
        <p role="status" className="px-2 py-1 text-muted-foreground">
          {source.isLoading ? 'Loading…' : source.empty}
        </p>
      )
    }
    return (
      <ul id="composer-suggestions" role="listbox" aria-label={source.name}>
        {options.map((option, index) => (
          <li
            key={option.id}
            id={`suggestion-${option.id}`}
            role="option"
            aria-selected={index === active}
            onClick={() => onChoose(option)}
            className="cursor-pointer rounded-md px-2 py-1 aria-selected:bg-accent"
          >
            <span className="font-medium">{option.title}</span>
            <span className="ml-2 line-clamp-1 text-xs text-muted-foreground">{option.detail}</span>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div
      ref={ref}
      // Keeps the field focused, or its blur would close the popup first.
      onMouseDown={(event) => event.preventDefault()}
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        const next = event.relatedTarget
        if (next !== field() && !event.currentTarget.contains(next)) onLeave()
      }}
      className="absolute bottom-full z-10 mb-1 max-h-52 w-full max-w-md overflow-y-auto rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md"
    >
      {content()}
    </div>
  )
}
