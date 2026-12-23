import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Loading } from '@/features/portal/states'
import { api } from '@/lib/api'
import type { Me } from '@/lib/types'
import { AuthLayout } from './AuthLayout'
import { INVALID_LINK, isStatus, linkError } from './linkErrors'
import { PasswordForm, type PasswordValues } from './PasswordForm'
import { ensureConfig, useEnterSession } from './session'
import { SignInLink } from './SignInLink'
import { useLinkToken } from './useLinkToken'

interface Invitation {
  name: string
  email: string
  organization: { name: string; slug: string }
}

export function AcceptInvitePage() {
  const token = useLinkToken()
  const client = useQueryClient()
  const accept = useEnterSession((values: PasswordValues) =>
    api<Me>('/invitations/accept', { method: 'POST', json: { token, ...values } }),
  )
  const lookup = useQuery({
    queryKey: ['invitation', token],
    queryFn: async () => {
      // A visitor coming straight from the email has no CSRF cookie yet.
      await ensureConfig(client)
      return api<{ invitation: Invitation }>('/invitations/lookup', {
        method: 'POST',
        json: { token },
      })
    },
    // Accepting uses the token up: never ask about it again after that.
    enabled: token !== '' && !accept.isPending && !accept.isSuccess,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  })
  const invitation = lookup.data?.invitation
  const dead = !token || isStatus(accept.error, 404) || isStatus(lookup.error, 404)

  return (
    <AuthLayout
      title="Accept your invitation"
      intro={
        invitation && !dead
          ? `Join ${invitation.organization.name} as ${invitation.name} (${invitation.email})`
          : 'Choose a password to get started.'
      }
      footer={<SignInLink />}
    >
      <meta name="referrer" content="no-referrer" />
      {dead ? (
        <p role="alert" className="mt-6 text-sm text-destructive">
          {INVALID_LINK}
        </p>
      ) : invitation ? (
        <PasswordForm
          submit="Set password and join"
          pending={accept.isPending}
          error={accept.error}
          onSubmit={(values) => accept.mutate(values)}
        />
      ) : lookup.isError ? (
        <div className="mt-6 space-y-3">
          <p role="alert" className="text-sm text-destructive">
            {linkError(lookup.error)}
          </p>
          <Button variant="outline" onClick={() => void lookup.refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <div className="mt-6">
          <Loading rows={2} />
        </div>
      )}
    </AuthLayout>
  )
}
