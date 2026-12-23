import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { cn } from '@/lib/utils'

/**
 * User-written Markdown. Raw HTML is never rendered (no rehype-raw) and
 * react-markdown drops `javascript:` and other unsafe URLs.
 */
export function MarkdownView({ children, className }: { children: string; className?: string }) {
  return (
    <div
      className={cn(
        'space-y-3 leading-7 break-words',
        '[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4',
        '[&_h1]:text-2xl [&_h1]:font-semibold [&_h2]:mt-6 [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:font-semibold',
        '[&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6',
        '[&_blockquote]:border-l-2 [&_blockquote]:pl-4 [&_blockquote]:text-muted-foreground',
        '[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:text-[0.9em]',
        '[&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-3 [&_pre_code]:p-0',
        '[&_table]:block [&_table]:overflow-x-auto [&_td]:border [&_td]:px-3 [&_td]:py-1 [&_th]:border [&_th]:px-3 [&_th]:py-1 [&_th]:text-left',
        '[&_img]:max-w-full [&_img]:rounded-lg',
        className,
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // The page owns the only h1.
          h1: 'h2',
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
}
