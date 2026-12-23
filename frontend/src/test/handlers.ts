import { http, HttpResponse } from 'msw'
import type { AppConfig, NotificationList, TicketList } from '@/lib/types'
import { analyticsReport, directoryFor, ticketDetailFor } from './fixtures'
import { kbHandlers } from './kb'
import { portalHandlers } from './portal'

/** Default API handlers shared by every test. Feature tasks add theirs here. */
export const handlers = [
  http.get('*/api/v1/config', () =>
    HttpResponse.json<AppConfig>({ ai_enabled: false, demo_enabled: true, signups_enabled: true }),
  ),
  http.get('*/api/v1/me', () => HttpResponse.json({ error: 'unauthenticated' }, { status: 401 })),
  // Before the empty defaults below: the first match wins.
  ...portalHandlers,
  ...kbHandlers,
  http.get('*/api/v1/tickets', () =>
    HttpResponse.json<TicketList>({ tickets: [], meta: { page: 1, pages: 1, count: 0 } }),
  ),
  http.get('*/api/v1/tickets/:number', ({ params }) =>
    HttpResponse.json({ ticket: ticketDetailFor(Number(params.number)) }),
  ),
  http.get('*/api/v1/tickets/:number/messages', () => HttpResponse.json({ messages: [] })),
  http.get('*/api/v1/tickets/:number/events', () => HttpResponse.json({ events: [] })),
  http.get('*/api/v1/canned_responses', () => HttpResponse.json({ canned_responses: [] })),
  http.get('*/api/v1/saved_views', () => HttpResponse.json({ saved_views: [] })),
  http.get('*/api/v1/teams', () => HttpResponse.json({ teams: [] })),
  http.get('*/api/v1/categories', () => HttpResponse.json({ categories: [] })),
  http.get('*/api/v1/tags', () => HttpResponse.json({ tags: [] })),
  http.get('*/api/v1/analytics', () => HttpResponse.json(analyticsReport())),
  http.get('*/api/v1/directory/users', () => HttpResponse.json(directoryFor([]))),
  http.get('*/api/v1/notifications', () =>
    HttpResponse.json<NotificationList>({ notifications: [], meta: { unread_count: 0 } }),
  ),
]
