import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import type { Me } from '@/lib/types'
import { AuthLayout, Field } from './AuthLayout'
import { errorText, useEnterSession, useConfig } from './session'

const schema = z.object({
  email: z.string().trim().min(1, 'Enter your email'),
  password: z.string().min(1, 'Enter your password'),
})
type Values = z.infer<typeof schema>

export function LoginPage() {
  const { data: config } = useConfig()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } })
  const login = useEnterSession((values: Values) =>
    api<Me>('/session', { method: 'POST', json: values }),
  )

  return (
    <AuthLayout
      title="Log in"
      intro="Welcome back to your workspace."
      footer={
        <>
          {config?.signups_enabled !== false && (
            <p>
              New here?{' '}
              <Link to="/signup" className="font-medium text-primary hover:underline">
                Create a workspace
              </Link>
            </p>
          )}
          <p>
            Just looking?{' '}
            <Link to="/demo" className="font-medium text-primary hover:underline">
              Try the one-click demo
            </Link>
          </p>
        </>
      }
    >
      <form
        noValidate
        className="mt-6 space-y-4"
        onSubmit={handleSubmit((values) => login.mutate(values))}
      >
        <Field
          label="Email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register('password')}
        />
        <p className="text-right text-sm">
          <Link to="/forgot-password" className="text-primary hover:underline">
            Forgot password?
          </Link>
        </p>
        {login.isError && (
          <p role="alert" className="text-sm text-destructive">
            {errorText(login.error)}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={login.isPending}>
          Log in
        </Button>
      </form>
    </AuthLayout>
  )
}
