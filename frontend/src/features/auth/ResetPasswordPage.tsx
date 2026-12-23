import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { AuthLayout } from './AuthLayout'
import { INVALID_LINK, isStatus } from './linkErrors'
import { PasswordForm, type PasswordValues } from './PasswordForm'
import { ensureConfig } from './session'
import { SignInLink } from './SignInLink'
import { useLinkToken } from './useLinkToken'

export function ResetPasswordPage() {
  const token = useLinkToken()
  const client = useQueryClient()
  const reset = useMutation({
    mutationFn: async (values: PasswordValues) => {
      await ensureConfig(client)
      await api<void>('/passwords', { method: 'PUT', json: { token, ...values } })
    },
  })
  const dead = !token || isStatus(reset.error, 404)

  return (
    <AuthLayout title="Reset your password" intro="Choose a new password." footer={<SignInLink />}>
      <meta name="referrer" content="no-referrer" />
      {reset.isSuccess ? (
        <div className="mt-6 space-y-2 text-sm">
          <p role="status">Your password has been changed.</p>
          <SignInLink>Sign in</SignInLink>
        </div>
      ) : dead ? (
        <p role="alert" className="mt-6 text-sm text-destructive">
          {INVALID_LINK}
        </p>
      ) : (
        <PasswordForm
          submit="Set new password"
          pending={reset.isPending}
          error={reset.error}
          onSubmit={(values) => reset.mutate(values)}
        />
      )}
    </AuthLayout>
  )
}
