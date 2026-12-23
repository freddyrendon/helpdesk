import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { api, ApiError } from '@/lib/api'
import { resetCable } from '@/lib/cable'
import { keys } from '@/lib/keys'
import type { ApiErrorBody, AppConfig, Me, Role } from '@/lib/types'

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

/**
 * Drops everything cached for the previous identity. `keep` names further queries
 * to leave in place (config always stays).
 */
export function forgetIdentity(client: QueryClient, ...keep: (readonly unknown[])[]) {
  const kept = [keys.config(), ...keep].map((key) => key[0])
  client.removeQueries({ predicate: (query) => !kept.includes(query.queryKey[0] as string) })
}

const ERROR_CODES: Record<string, string> = {
  invalid_credentials: 'Wrong email or password.',
  signups_disabled: 'Creating new workspaces is turned off here. Try the one-click demo instead.',
  invalid_csrf_token: 'This page was out of date. Reload and try again.',
}

export function errorText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 429) return 'Too many attempts. Wait a few minutes and try again.'
    const { error: code, errors } = (error.body ?? {}) as ApiErrorBody
    if (code && ERROR_CODES[code]) return ERROR_CODES[code]
    if (errors?.length) return errors.join(', ')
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
    onSuccess: async (me) => {
      // An old `/me` still in flight must not overwrite the new identity.
      await client.cancelQueries({ queryKey: keys.me() })
      resetCable()
      // Mounted components are watching `me`: update that query, never replace it.
      forgetIdentity(client, keys.me())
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
