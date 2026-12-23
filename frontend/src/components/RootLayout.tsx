import { useQueryClient } from '@tanstack/react-query'
import { Suspense, useEffect } from 'react'
import { Outlet, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { FullPageLoader } from '@/components/FullPageStatus'
import { Toaster } from '@/components/ui/sonner'
import { forgetIdentity } from '@/features/auth/session'
import { SESSION_EXPIRED_EVENT } from '@/lib/api'
import { resetCable } from '@/lib/cable'

export function RootLayout() {
  const navigate = useNavigate()
  const client = useQueryClient()

  useEffect(() => {
    const onExpired = () => {
      resetCable()
      toast("Your demo session expired — here's a fresh one", { id: 'session-expired' })
      void Promise.resolve(navigate('/demo', { replace: true })).then(() => forgetIdentity(client))
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired)
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired)
  }, [navigate, client])

  return (
    <>
      <Suspense fallback={<FullPageLoader />}>
        <Outlet />
      </Suspense>
      <Toaster />
    </>
  )
}
