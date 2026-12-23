import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'

/**
 * The `?token=` of an emailed link, kept in memory and taken out of the address
 * bar (a `history.replaceState`), so it stays out of history and screenshots.
 */
export function useLinkToken() {
  const [params] = useSearchParams()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [token] = useState(() => params.get('token') ?? '')
  const inUrl = params.has('token')

  useEffect(() => {
    if (inUrl) void navigate(pathname, { replace: true })
  }, [inUrl, pathname, navigate])

  return token
}
