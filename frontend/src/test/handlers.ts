import { http, HttpResponse } from 'msw'
import type { AppConfig } from '@/lib/types'
import { kbHandlers } from './kb'
import { portalHandlers } from './portal'

/** Default API handlers shared by every test. Feature tasks add theirs here. */
export const handlers = [
  http.get('*/api/v1/config', () =>
    HttpResponse.json<AppConfig>({ ai_enabled: false, demo_enabled: true }),
  ),
  http.get('*/api/v1/me', () => HttpResponse.json({ error: 'unauthenticated' }, { status: 401 })),
  ...portalHandlers,
  ...kbHandlers,
]
