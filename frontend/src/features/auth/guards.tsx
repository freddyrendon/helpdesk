import { Fragment, type ReactNode } from 'react'
import { Navigate, useParams } from 'react-router'
import { FullPageLoader } from '@/components/FullPageStatus'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import type { Me } from '@/lib/types'
import { homePath } from './session'
import { useMe } from './useMe'

function RequireUser({ children }: { children: (me: Me) => ReactNode }) {
  const { me, error, refetch } = useMe()

  if (error instanceof ApiError && error.status === 401) return <Navigate to="/demo" replace />
  if (me) return children(me)
  if (!error) return <FullPageLoader />

  return (
    <div role="alert" className="flex min-h-svh flex-col items-center justify-center gap-3 p-6">
      <p className="text-muted-foreground">We could not reach the help desk.</p>
      <Button onClick={() => void refetch()}>Try again</Button>
    </div>
  )
}

export function RequireStaff({ children }: { children: ReactNode }) {
  return (
    <RequireUser>
      {(me) =>
        me.user.role === 'customer' ? (
          <Navigate to={homePath(me)} replace />
        ) : (
          // A new identity remounts everything below, so state and sockets start over.
          <Fragment key={me.user.id}>{children}</Fragment>
        )
      }
    </RequireUser>
  )
}

export function RequireCustomer({ children }: { children: ReactNode }) {
  const { slug } = useParams()

  return (
    <RequireUser>
      {(me) =>
        me.user.role === 'customer' && me.organization.slug === slug ? (
          children
        ) : (
          <Navigate to={homePath(me)} replace />
        )
      }
    </RequireUser>
  )
}
