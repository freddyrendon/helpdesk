import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { server } from '@/test/server'
import { api, ApiError, SESSION_EXPIRED_EVENT } from './api'

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function mockFetch(response: Response) {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function sentHeaders(fetchMock: ReturnType<typeof mockFetch>) {
  return new Headers(fetchMock.mock.calls[0][1]?.headers)
}

describe('api', () => {
  const onExpired = vi.fn()
  window.addEventListener(SESSION_EXPIRED_EVENT, onExpired)

  afterEach(() => {
    onExpired.mockClear()
    document.head.innerHTML = ''
    document.cookie = 'CSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT'
  })

  it('requests /api/v1 with credentials and resolves the parsed body', async () => {
    const fetchMock = mockFetch(json({ user: { id: 1 } }))

    await expect(api('/me')).resolves.toEqual({ user: { id: 1 } })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/me',
      expect.objectContaining({ credentials: 'include' }),
    )
  })

  it('rejects with ApiError and announces an expired session', async () => {
    mockFetch(json({ error: 'session_expired' }, 401))

    const error = await api('/me').catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 401,
      body: { error: 'session_expired' },
      message: 'session_expired',
    })
    expect(onExpired).toHaveBeenCalledOnce()
    expect(SESSION_EXPIRED_EVENT).toBe('helpdesk:session-expired')
  })

  it('does not announce expiry for other 401s', async () => {
    mockFetch(json({ error: 'unauthenticated' }, 401))

    await expect(api('/me')).rejects.toMatchObject({ status: 401 })
    expect(onExpired).not.toHaveBeenCalled()
  })

  it('joins validation errors into the message', async () => {
    mockFetch(json({ errors: ['Name is required', 'Email is taken'] }, 422))

    await expect(api('/users')).rejects.toMatchObject({
      status: 422,
      message: 'Name is required, Email is taken',
    })
  })

  it('survives a non-JSON error page', async () => {
    mockFetch(new Response('<h1>Bad gateway</h1>', { status: 502 }))

    await expect(api('/me')).rejects.toMatchObject({
      status: 502,
      message: 'Request failed (502)',
    })
  })

  it('resolves undefined for an empty 202', async () => {
    mockFetch(new Response(null, { status: 202 }))

    await expect(api('/passwords', { method: 'POST' })).resolves.toBeUndefined()
  })

  it('resolves undefined for 204 responses', async () => {
    mockFetch(new Response(null, { status: 204 }))

    await expect(api('/session', { method: 'DELETE' })).resolves.toBeUndefined()
  })

  it('rejects a successful response that is not JSON', async () => {
    mockFetch(new Response('<!doctype html><title>SPA</title>', { status: 200 }))

    const error = await api('/me').catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 200 })
  })

  it('rejects an empty 200', async () => {
    mockFetch(new Response('', { status: 200 }))

    await expect(api('/me')).rejects.toBeInstanceOf(ApiError)
  })

  it('serialises the json option', async () => {
    const fetchMock = mockFetch(json({}))

    await api('/session', { method: 'POST', json: { email: 'a@b.co' } })

    expect(fetchMock.mock.calls[0][1]?.body).toBe('{"email":"a@b.co"}')
    expect(sentHeaders(fetchMock).get('Content-Type')).toBe('application/json')
  })

  it('leaves the content type of FormData to the browser', async () => {
    const fetchMock = mockFetch(json({}))

    await api('/tickets', { method: 'POST', body: new FormData() })

    expect(sentHeaders(fetchMock).has('Content-Type')).toBe(false)
  })

  it('sends the CSRF token from the meta tag', async () => {
    document.head.innerHTML = '<meta name="csrf-token" content="from-meta">'
    const fetchMock = mockFetch(json({}))

    await api('/session', { method: 'DELETE' })

    expect(sentHeaders(fetchMock).get('X-CSRF-Token')).toBe('from-meta')
  })

  it('falls back to the CSRF-TOKEN cookie', async () => {
    document.cookie = 'CSRF-TOKEN=from%3Dcookie'
    const fetchMock = mockFetch(json({}))

    await api('/session', { method: 'DELETE' })

    expect(sentHeaders(fetchMock).get('X-CSRF-Token')).toBe('from=cookie')
  })

  it('works against the msw test server', async () => {
    await expect(api('/config')).resolves.toEqual({
      ai_enabled: false,
      demo_enabled: true,
      signups_enabled: true,
    })
    server.use(http.get('*/api/v1/config', () => HttpResponse.json({ ai_enabled: true })))
    await expect(api('/config')).resolves.toEqual({ ai_enabled: true })
  })
})
