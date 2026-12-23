import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import type { Me } from '@/lib/types'
import { AuthLayout, Field } from './AuthLayout'
import { errorText, useConfig, useEnterSession } from './session'

const schema = z.object({
  organization_name: z.string().trim().min(1, 'Name your workspace'),
  name: z.string().trim().min(1, 'Enter your name'),
  email: z.string().trim().pipe(z.email('Enter a valid email')),
  password: z.string().min(8, 'Use at least 8 characters'),
})
type Values = z.infer<typeof schema>

export function SignupPage() {
  const { data: config } = useConfig()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { organization_name: '', name: '', email: '', password: '' },
  })
  const signup = useEnterSession((values: Values) =>
    api<Me>('/registrations', { method: 'POST', json: values }),
  )

  if (config?.signups_enabled === false) {
    return (
      <AuthLayout
        title="Sign up"
        intro="Creating new workspaces is turned off on this public demo."
        footer={
          <p>
            Already have an account?{' '}
            <Link to="/login" className="font-medium text-primary hover:underline">
              Log in
            </Link>
          </p>
        }
      >
        <Button asChild size="lg" className="mt-6 w-full">
          <Link to="/demo">Try the one-click demo</Link>
        </Button>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Sign up"
      intro="Create a workspace. You will be its first admin."
      footer={
        <p>
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-primary hover:underline">
            Log in
          </Link>
        </p>
      }
    >
      <form
        noValidate
        className="mt-6 space-y-4"
        onSubmit={handleSubmit((values) => signup.mutate(values))}
      >
        <Field
          label="Workspace name"
          autoComplete="organization"
          error={errors.organization_name?.message}
          {...register('organization_name')}
        />
        <Field
          label="Your name"
          autoComplete="name"
          error={errors.name?.message}
          {...register('name')}
        />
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
          autoComplete="new-password"
          error={errors.password?.message}
          {...register('password')}
        />
        {signup.isError && (
          <p role="alert" className="text-sm text-destructive">
            {errorText(signup.error)}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={signup.isPending}>
          Create workspace
        </Button>
      </form>
    </AuthLayout>
  )
}
