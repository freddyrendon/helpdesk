import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { api, ApiError } from '@/lib/api'
import { resetCable } from '@/lib/cable'
import { keys } from '@/lib/keys'
import type { AppConfig, Me, Role } from '@/lib/types'

const configQuery = {
  queryKey: keys.config(),
  queryFn: () => api<AppConfig>('/config'),
  staleTime: Infinity,
}

export const useConfig = () => useQuery(configQuery)

/** `GET /config` sets the CSRF cookie, so it must have answered before any non-GET. */
export const ensureConfig = (client: QueryClient) => client.ensureQueryData(configQuery)

export function homePath({ user, organization }: Me) {
  return user.role === 'customer' ? `/o/${organization.slug}` : '/app/tickets'
}

/** Drops everything cached for the previous identity. */
export function forgetIdentity(client: QueryClient) {
  client.removeQueries({ predicate: (query) => query.queryKey[0] !== keys.config()[0] })
}

export function errorText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 429) return 'Too many attempts. Wait a few minutes and try again.'
    if (error.message === 'invalid_credentials') return 'Wrong email or password.'
    if (error.status === 422) return error.message
  }
  return 'Something went wrong. Please try again.'
}

/** A request that signs the visitor in as someone, then takes them to that persona's home. */
export function useEnterSession<V>(request: (variables: V) => Promise<Me>) {
  const client = useQueryClient()
  const navigate = useNavigate()

  return useMutation({
    mutationFn: async (variables: V) => {
      await ensureConfig(client)
      return request(variables)
    },
    onSuccess: (me) => {
      resetCable()
      forgetIdentity(client)
      client.setQueryData(keys.me(), me)
      return navigate(homePath(me))
    },
  })
}

export const startDemo = (role: Role) => api<Me>('/demo', { method: 'POST', json: { role } })
export const switchDemoRole = (role: Role) =>
  api<Me>('/demo/switch', { method: 'POST', json: { role } })

export function useSignOut() {
  const client = useQueryClient()
  const navigate = useNavigate()

  return useMutation({
    mutationFn: async () => {
      await ensureConfig(client)
      await api<void>('/session', { method: 'DELETE' })
    },
    onSuccess: async () => {
      resetCable()
      // Leave the signed-in pages first, so none of them refetches as a stranger.
      await navigate('/demo')
      forgetIdentity(client)
    },
    onError: (error) => toast.error(errorText(error)),
  })
}
