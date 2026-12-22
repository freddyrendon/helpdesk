import { Construction } from 'lucide-react'
import { useParams } from 'react-router'
import { EmptyState } from './EmptyState'

/** Stand-in page until a feature task replaces the route. `:param` in the title is filled from the URL. */
export function Placeholder({ title }: { title: string }) {
  const params = useParams()
  const heading = title.replace(/:(\w+)/g, (token, name: string) => params[name] ?? token)

  return (
    <section className="mx-auto w-full max-w-5xl space-y-6 p-6">
      <h1 className="text-2xl font-semibold tracking-tight">{heading}</h1>
      <EmptyState icon={Construction} title="Nothing here yet" />
    </section>
  )
}
