/** Compact length of time, two units at most: `<1m`, `12m`, `2h 5m`, `3d 4h`. */
export function duration(ms: number) {
  const minutes = Math.floor(Math.abs(ms) / 60_000)
  if (minutes < 1) return '<1m'
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`
  const days = Math.floor(hours / 24)
  return hours % 24 ? `${days}d ${hours % 24}h` : `${days}d`
}

export function ago(iso: string, now: number) {
  const ms = now - Date.parse(iso)
  return ms < 60_000 ? 'just now' : `${duration(ms).split(' ')[0]} ago`
}

export const label = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ')
