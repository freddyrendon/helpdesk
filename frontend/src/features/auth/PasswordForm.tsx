import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Field } from './AuthLayout'
import { linkError } from './linkErrors'

const schema = z
  .object({
    password: z.string().min(8, 'Use at least 8 characters'),
    password_confirmation: z.string(),
  })
  .refine((values) => values.password === values.password_confirmation, {
    path: ['password_confirmation'],
    message: 'The passwords do not match',
    // Alongside the length complaint, not after it is fixed.
    when: () => true,
  })

export type PasswordValues = z.infer<typeof schema>

export function PasswordForm({
  submit,
  pending,
  error,
  onSubmit,
}: {
  submit: string
  pending: boolean
  error: unknown
  onSubmit: (values: PasswordValues) => void
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<PasswordValues>({
    resolver: zodResolver(schema),
    defaultValues: { password: '', password_confirmation: '' },
  })

  return (
    <form noValidate className="mt-6 space-y-4" onSubmit={handleSubmit(onSubmit)}>
      <Field
        label="New password"
        type="password"
        autoComplete="new-password"
        error={errors.password?.message}
        {...register('password')}
      />
      <Field
        label="Confirm password"
        type="password"
        autoComplete="new-password"
        error={errors.password_confirmation?.message}
        {...register('password_confirmation')}
      />
      {Boolean(error) && (
        <p role="alert" className="text-sm text-destructive">
          {linkError(error)}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {submit}
      </Button>
    </form>
  )
}
