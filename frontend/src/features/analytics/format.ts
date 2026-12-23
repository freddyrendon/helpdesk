import { duration } from '@/lib/format'

const DASH = '—'

export const count = (value: number) => value.toLocaleString('en-US')
export const minutes = (value: number | null) => (value === null ? DASH : duration(value * 60_000))
export const percent = (value: number | null) => (value === null ? DASH : `${value}%`)
export const rating = (value: number | null) => (value === null ? DASH : value.toFixed(1))

/** `2026-12-21` as `Dec 21`, or `Dec 21, 2026`. Already a local day, so no zone shifts it. */
export const shortDay = (date: string, withYear = false) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: withYear ? 'numeric' : undefined,
    timeZone: 'UTC',
  })

const unknownZones = new Set<string>()

/** Today's date in the organization's zone. */
export function today(timeZone: string, now = new Date()) {
  const options = { year: 'numeric', month: '2-digit', day: '2-digit' } as const
  try {
    return new Intl.DateTimeFormat('en-CA', { ...options, timeZone }).format(now)
  } catch {
    // Rails also accepts its own zone names, which Intl does not know.
    if (!unknownZones.has(timeZone)) {
      unknownZones.add(timeZone)
      console.warn(`Unknown time zone "${timeZone}"; dates follow this browser's zone`)
    }
    return new Intl.DateTimeFormat('en-CA', options).format(now)
  }
}

export function addDays(date: string, days: number) {
  const at = new Date(`${date}T00:00:00Z`)
  at.setUTCDate(at.getUTCDate() + days)
  return at.toISOString().slice(0, 10)
}
