import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { keys } from '@/lib/keys'
import type { Abilities, Me } from '@/lib/types'

export function useMe() {
  const query = useQuery({
    queryKey: keys.me(),
    queryFn: () => api<Me>('/me'),
    staleTime: 5 * 60_000,
    // "Signed out" is an answer; a component mounting later must not ask again.
    retryOnMount: false,
  })

  return {
    me: query.data,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    can: (ability: keyof Abilities) => query.data?.abilities[ability] ?? false,
  }
}
