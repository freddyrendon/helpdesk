import { FileText } from 'lucide-react'
import { Link } from 'react-router'
import { useSuggestions } from './api'

/** Shown under the subject field. Opens in a new tab so the draft is kept. */
export function ArticleSuggestions({ slug, text }: { slug: string; text: string }) {
  const articles = useSuggestions(slug, text)

  return (
    <div aria-live="polite">
      {articles.length > 0 && (
        <div className="rounded-lg border bg-muted/50 p-3">
          <p className="text-sm font-medium">These articles might help</p>
          <ul className="mt-2 space-y-1">
            {articles.map((article) => (
              <li key={article.slug}>
                <Link
                  to={`/o/${slug}/kb/${article.slug}`}
                  target="_blank"
                  className="flex items-center gap-2 text-sm text-primary underline-offset-4 hover:underline"
                >
                  <FileText aria-hidden className="size-4" />
                  {article.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
