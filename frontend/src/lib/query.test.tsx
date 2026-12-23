import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import { queryClient } from './query'

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
)

async function attemptsFor(status: number) {
  const queryFn = vi.fn().mockRejectedValue(new ApiError(status, undefined))
  const { result } = renderHook(
    () => useQuery({ queryKey: ['retry', status], queryFn, retryDelay: 0 }),
    { wrapper },
  )
  await waitFor(() => expect(result.current.isError).toBe(true))
  return queryFn.mock.calls.length
}

describe('queryClient', () => {
  afterEach(() => queryClient.clear())

  it.each([401, 403, 404, 422, 429])('does not retry a %i', async (status) => {
    expect(await attemptsFor(status)).toBe(1)
  })

  it('retries a server error twice', async () => {
    expect(await attemptsFor(503)).toBe(3)
  })
})
