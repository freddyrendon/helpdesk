/** 90 → "1h 30m". */
export function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return [hours && `${hours}h`, rest && `${rest}m`].filter(Boolean).join(' ') || '0m'
}

/** "4h", "1h 30m", "45m" or a bare number of minutes. Null when it is none of those. */
export function parseDuration(text: string) {
  const match = /^\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*m?)?\s*$/i.exec(text)
  if (!match || (!match[1] && !match[2])) return null
  const minutes = Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0)
  // The API's bounds.
  return minutes > 0 && minutes < 1_000_000 ? minutes : null
}

/** "on_hold" → "On hold". */
export const label = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ')
