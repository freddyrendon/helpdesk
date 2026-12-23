import { lazy, Suspense, type ReactNode } from 'react'
import type { RouteObject } from 'react-router'
import { FullPageLoader } from '@/components/FullPageStatus'

/* eslint-disable react-refresh/only-export-components -- a route table, not a component module */

const AcceptInvitePage = lazy(() =>
  import('./AcceptInvitePage').then((m) => ({ default: m.AcceptInvitePage })),
)
const ResetPasswordPage = lazy(() =>
  import('./ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })),
)
const ForgotPasswordPage = lazy(() =>
  import('./ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })),
)

const onDemand = (page: ReactNode) => <Suspense fallback={<FullPageLoader />}>{page}</Suspense>

/** Public: these are reached from an email, or by someone who cannot sign in. */
export const passwordRoutes: RouteObject[] = [
  { path: '/accept-invite', element: onDemand(<AcceptInvitePage />) },
  { path: '/reset-password', element: onDemand(<ResetPasswordPage />) },
  { path: '/forgot-password', element: onDemand(<ForgotPasswordPage />) },
]
