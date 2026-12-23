/** What the emailed-link and password screens say when the API refuses. */
import { ApiError } from '@/lib/api'
import { errorText } from './session'

export const INVALID_LINK = 'This link is invalid or has expired'

export const isStatus = (error: unknown, status: number) =>
  error instanceof ApiError && error.status === status

export function linkError(error: unknown) {
  if (isStatus(error, 404)) return INVALID_LINK
  if (isStatus(error, 429)) return 'Too many attempts, try again in a minute'
  return errorText(error)
}
