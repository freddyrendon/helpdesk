export const MAX_FILES = 5
export const MAX_FILE_SIZE = 5 * 1024 * 1024

/** Why the server would refuse these files, in its words, or null. */
export function fileError(files: File[]) {
  if (files.length > MAX_FILES) return 'At most 5 attachments'
  if (files.some((file) => file.size > MAX_FILE_SIZE)) return 'Attachments must be 5 MB or smaller'
  return null
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
