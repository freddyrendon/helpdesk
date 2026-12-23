import { Paperclip, X } from 'lucide-react'
import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { fileError, formatSize } from '@/lib/files'

export function FilePicker({
  files,
  onChange,
}: {
  files: File[]
  onChange: (files: File[]) => void
}) {
  const id = useId()
  const error = fileError(files)

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="flex items-center gap-1.5 text-sm font-medium">
        <Paperclip aria-hidden className="size-4" /> Attachments
      </label>
      <input
        id={id}
        type="file"
        multiple
        aria-describedby={`${id}-hint`}
        aria-invalid={Boolean(error)}
        className="block w-full text-sm text-muted-foreground file:mr-3 file:cursor-pointer file:rounded-lg file:border file:bg-background file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-foreground"
        onChange={(event) => {
          onChange([...files, ...Array.from(event.target.files ?? [])])
          // So the same file can be picked again after removing it.
          event.target.value = ''
        }}
      />
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        Up to 5 files, 5 MB each.
      </p>
      {files.length > 0 && (
        <ul className="space-y-1">
          {files.map((file, index) => (
            <li
              key={`${index}-${file.name}`}
              className="flex items-center gap-2 rounded-md bg-muted px-2 py-1 text-sm"
            >
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <span className="text-xs text-muted-foreground">{formatSize(file.size)}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Remove ${file.name}`}
                onClick={() => onChange(files.filter((_, i) => i !== index))}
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
    </div>
  )
}
