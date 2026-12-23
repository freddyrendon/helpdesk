import { format } from 'date-fns'
import { Mail } from 'lucide-react'
import { useState } from 'react'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useOutboundEmails, type OutboundEmail } from './api'
import { Loaded, Pager, SectionHeader } from './ui'

export function OutboxSection() {
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<OutboundEmail>()
  const emails = useOutboundEmails(page)

  return (
    <>
      <SectionHeader
        title="Outbox"
        description="Emails the help desk would have sent. Nothing leaves the building."
      />
      <Loaded query={emails}>
        {({ outbound_emails: rows, meta }) =>
          rows.length === 0 ? (
            <EmptyState
              icon={Mail}
              title="No emails yet"
              description="Invitations, password resets and ticket notifications show up here."
            />
          ) : (
            <>
              <ul className="divide-y rounded-lg border">
                {rows.map((email) => (
                  <li key={email.id}>
                    <button
                      type="button"
                      aria-current={selected?.id === email.id}
                      onClick={() => setSelected(email)}
                      className={cn(
                        'w-full px-3 py-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset',
                        selected?.id === email.id && 'bg-muted',
                      )}
                    >
                      <span className="block text-sm font-medium">{email.subject}</span>
                      <span className="block text-xs text-muted-foreground">
                        To {email.to} · {format(new Date(email.created_at), 'MMM d, HH:mm')}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <Pager
                page={meta.page}
                pages={meta.pages}
                onPage={(next) => {
                  setSelected(undefined)
                  setPage(next)
                }}
              />
            </>
          )
        }
      </Loaded>
      {selected && <Preview email={selected} />}
    </>
  )
}

/** The email's links into this app, one per address. */
function appLinks(html: string) {
  const links = new Map<string, string>()
  for (const anchor of new DOMParser().parseFromString(html, 'text/html').querySelectorAll('a[href]')) {
    const href = anchor.getAttribute('href')!
    if (!URL.canParse(href, window.location.origin)) continue
    const url = new URL(href, window.location.origin)
    if (url.origin !== window.location.origin || links.has(url.href)) continue
    links.set(url.href, anchor.textContent?.trim() || url.pathname)
  }
  return [...links]
}

function Preview({ email }: { email: OutboundEmail }) {
  const links = appLinks(email.html_body ?? '')

  return (
    <section aria-labelledby="preview-subject" className="space-y-2">
      <h2 id="preview-subject" className="font-medium">
        {email.subject}
      </h2>
      {email.html_body ? (
        // No scripts, forms or access to this page. Links may open an ordinary new tab,
        // which is how a demo visitor follows an invitation or reset link.
        <iframe
          title="Email preview"
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          srcDoc={`<base target="_blank" rel="noopener">${email.html_body}`}
          className="h-96 w-full rounded-lg border bg-white"
        />
      ) : (
        <pre className="rounded-lg border p-3 text-sm whitespace-pre-wrap">{email.text_body}</pre>
      )}
      {links.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {links.map(([href, text]) => (
            <li key={href}>
              <Button asChild variant="outline" size="sm">
                <a href={href} target="_blank" rel="noopener noreferrer">
                  Open link: {text}
                </a>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
