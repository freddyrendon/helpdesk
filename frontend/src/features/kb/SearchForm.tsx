import { Search } from 'lucide-react'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useShortcut } from '@/lib/shortcuts'

/** Help center search. `/` focuses it. */
export function SearchForm({ slug, initial = '' }: { slug: string; initial?: string }) {
  const [text, setText] = useState(initial)
  const input = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  useShortcut('/', (event) => {
    event.preventDefault()
    input.current?.focus()
  })

  return (
    <form
      role="search"
      className="flex gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        const q = text.trim()
        void navigate(`/o/${slug}/kb${q ? `?${new URLSearchParams({ q })}` : ''}`)
      }}
    >
      <div className="relative flex-1">
        <Search
          aria-hidden
          className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={input}
          type="search"
          aria-label="Search the help center"
          placeholder="Search for answers…"
          className="h-11 bg-background pl-9 text-foreground"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <Button type="submit" size="lg" className="h-11 px-5">
        Search
      </Button>
    </form>
  )
}
