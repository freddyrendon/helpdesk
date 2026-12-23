import { type ComponentProps, type ReactNode } from 'react'
import { MarkdownView } from '@/components/MarkdownView'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

type MarkdownEditorProps = Omit<ComponentProps<'textarea'>, 'value' | 'children'> & {
  value: string
  /** Names the field. */
  label: string
  preview: boolean
  onPreviewChange: (preview: boolean) => void
  /** Anything that floats below the field, such as a suggestion list. */
  children?: ReactNode
}

/** A Markdown field with Write and Preview. */
export function MarkdownEditor(all: MarkdownEditorProps) {
  const { value, label, preview, onPreviewChange, children, className, ...props } = all

  return (
    <div className="space-y-1">
      <div className="flex gap-1">
        {[false, true].map((each) => (
          <Button
            key={String(each)}
            type="button"
            size="xs"
            variant={preview === each ? 'secondary' : 'ghost'}
            aria-pressed={preview === each}
            onClick={() => onPreviewChange(each)}
          >
            {each ? 'Preview' : 'Write'}
          </Button>
        ))}
      </div>
      {preview && (
        <div className="min-h-24 rounded-lg border bg-background px-3 py-2 text-sm">
          {value.trim() ? (
            <MarkdownView>{value}</MarkdownView>
          ) : (
            <p className="text-muted-foreground">Nothing to preview</p>
          )}
        </div>
      )}
      {/* Kept mounted so focus and the caret survive a look at the preview. */}
      <div className={cn('relative', preview && 'hidden')}>
        <Textarea
          aria-label={label}
          value={value}
          className={cn('max-h-64 min-h-24 bg-background', className)}
          {...props}
        />
        {children}
      </div>
    </div>
  )
}
