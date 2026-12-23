import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { AuthLayout, Field } from './AuthLayout'
import { linkError } from './linkErrors'
import { ensureConfig, useConfig } from './session'
import { SignInLink } from './SignInLink'

const schema = z.object({ email: z.string().trim().min(1, 'Enter your email') })
type Values = z.infer<typeof schema>

export function ForgotPasswordPage() {
  const client = useQueryClient()
  const demo = useConfig().data?.demo_enabled
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: '' } })
  const request = useMutation({
    mutationFn: async (values: Values) => {
      await ensureConfig(client)
      await api<void>('/passwords', { method: 'POST', json: values })
    },
  })

  return (
    <AuthLayout
      title="Forgot password"
      intro="We'll email you a link to set a new one."
      footer={<SignInLink />}
    >
      {request.isSuccess ? (
        // The same answer whether or not the address is known.
        <p role="status" className="mt-6 text-sm">
          If an account exists, we've sent a link.
        </p>
      ) : (
        <form
          noValidate
          className="mt-6 space-y-4"
          onSubmit={handleSubmit((values) => request.mutate(values))}
        >
          <Field
            label="Email"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register('email')}
          />
          {request.isError && (
            <p role="alert" className="text-sm text-destructive">
              {linkError(request.error)}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={request.isPending}>
            Send reset link
          </Button>
        </form>
      )}
      {demo && (
        <p className="mt-4 text-xs text-muted-foreground">
          In the demo no email is sent: emails land in the admin Outbox.
        </p>
      )}
    </AuthLayout>
  )
}
