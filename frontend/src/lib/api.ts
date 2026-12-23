import type { ApiErrorBody } from './types'

/** Fired on `window` when the API says the visitor's session (or sandbox) is gone. */
export const SESSION_EXPIRED_EVENT = 'helpdesk:session-expired'

export class ApiError extends Error {
  override name = 'ApiError'
  readonly status: number
  readonly body: unknown

  constructor(status: number, body: unknown) {
    super(errorMessage(status, body))
    this.status = status
    this.body = body
  }
}

export type ApiInit = RequestInit & { json?: unknown }

export async function api<T>(path: string, init: ApiInit = {}): Promise<T> {
  const { json, headers: initHeaders, ...rest } = init
  const headers = new Headers(initHeaders)
  headers.set('Accept', 'application/json')

  const token = csrfToken()
  if (token) headers.set('X-CSRF-Token', token)

  if (json !== undefined) {
    headers.set('Content-Type', 'application/json')
    rest.body = JSON.stringify(json)
  }

  const response = await fetch(`/api/v1${path}`, {
    ...rest,
    headers,
    credentials: 'include',
  })
  const { body, isJson } = await parseBody(response)

  if (!response.ok) {
    if (response.status === 401 && (body as ApiErrorBody | undefined)?.error === 'session_expired') {
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT))
    }
    throw new ApiError(response.status, body)
  }

  // A 2xx that is not JSON (say, the SPA's own HTML) is not an answer from the API.
  // 202 and 204 say "done" with no body.
  if (!isJson && ![202, 204].includes(response.status)) throw new ApiError(response.status, body)

  return body as T
}

/** Parsed when the body is JSON, raw text otherwise, undefined when empty. */
async function parseBody(response: Response): Promise<{ body: unknown; isJson: boolean }> {
  const text = await response.text()
  if (!text) return { body: undefined, isJson: false }
  try {
    return { body: JSON.parse(text), isJson: true }
  } catch {
    return { body: text, isJson: false }
  }
}

function csrfToken(): string | undefined {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')
  if (meta?.content) return meta.content

  const cookie = document.cookie.split('; ').find((c) => c.startsWith('CSRF-TOKEN='))
  return cookie && decodeURIComponent(cookie.slice('CSRF-TOKEN='.length))
}

function errorMessage(status: number, body: unknown): string {
  if (typeof body === 'object' && body !== null) {
    const { error, errors } = body as ApiErrorBody
    if (error) return error
    if (errors?.length) return errors.join(', ')
  }
  return `Request failed (${status})`
}
