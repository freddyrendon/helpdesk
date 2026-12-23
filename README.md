# Help Desk

A multi-tenant, Zendesk-style support desk: agent workspace, customer portal,
knowledge base, SLA timers and live updates. Rails 8.1 JSON API with a React 19
single-page app, in one deployable.

![Ticket queue](docs/screenshots/queue-light.png)

**Live demo:** _link coming after the first deploy_ (see [DEPLOY.md](DEPLOY.md)).
Pick Admin, Lead, Agent or Customer and you get a private copy of a sample help
desk with about 400 tickets. No sign-up needed.

| | |
|---|---|
| ![Dark mode queue](docs/screenshots/queue-dark.png) | ![Ticket detail](docs/screenshots/ticket-detail.png) |
| ![Analytics dashboard](docs/screenshots/dashboard.png) | ![Customer portal](docs/screenshots/portal.png) |
| ![Admin console](docs/screenshots/admin.png) | |

## Features

- **Agent workspace:** filters, full-text search, saved views, bulk actions,
  keyboard shortcuts and a command palette.
- **Tickets:** public replies and internal notes, Markdown, attachments, canned
  responses, an audit timeline, presence and typing indicators.
- **SLAs:** first-response and resolution targets per priority, counted in each
  organization's business hours and time zone.
- **Customer portal and knowledge base:** submit and follow requests, article
  suggestions while typing, satisfaction ratings.
- **Administration:** users and invitations, teams, SLA policies, automations,
  audit log, email outbox.
- **Analytics:** volume, backlog, response times, SLA attainment, CSAT, busiest hours.
- **Live updates and notifications** over Action Cable.
- **Optional AI assist** (thread summaries and suggested replies; a triage endpoint) with the Claude
  API. Hidden unless `ANTHROPIC_API_KEY` is set.

## Architecture

```mermaid
flowchart LR
  browser["React SPA<br>(TanStack Query, Action Cable client)"]
  subgraph rails["Rails 8.1 (one Puma process)"]
    api["/api/v1 JSON API<br>Pundit policies"]
    cable["/cable"]
    jobs["Solid Queue<br>SLA breaches, sandbox purge, mail"]
  end
  db[("PostgreSQL 17<br>data, search, cache, queue,<br>cable, attachments")]
  claude["Claude API<br>(optional)"]

  browser -- "cookie session + CSRF" --> api
  browser <-- WebSocket --> cable
  api --> db
  cable --> db
  jobs --> db
  api -.-> claude
```

Every record belongs to an organization and is reached through the signed-in
user's organization; another tenant's record is a 404. Demo visitors get a cloned
sandbox organization that is purged after 24 idle hours.

**Stack:** Ruby 3.4, Rails 8.1, PostgreSQL 17, Pundit, pg_search, Pagy, Solid
Queue / Cache / Cable, Active Storage · React 19, TypeScript, Vite, React Router,
TanStack Query, Tailwind CSS 4, shadcn/ui, Recharts · RSpec, Vitest, Playwright,
GitHub Actions.

## Local setup

You need Docker, Ruby 3.4 (`mise install` reads `.mise.toml`), Node 22+ and pnpm.

```sh
docker compose up -d db                      # Postgres 17 on port 5433
bundle install && pnpm -C frontend install
bin/rails db:prepare                         # creates the database and the demo
bin/rails server                             # API on http://localhost:3000
pnpm -C frontend dev                         # app on http://localhost:5173
```

Open http://localhost:5173. Mail is never sent; read it at
http://localhost:3000/letter_opener.

## Testing

```sh
bundle exec rspec && bundle exec rubocop && bundle exec brakeman
pnpm -C frontend test && pnpm -C frontend typecheck && pnpm -C frontend lint
pnpm -C frontend exec playwright install chromium   # once
pnpm -C frontend e2e                                # builds the SPA, serves it from Rails
```

The end-to-end tests use their own database (`helpdesk_e2e`, rebuilt each run)
and port 3100 (`E2E_PORT`, `E2E_DATABASE_URL` to change).
`pnpm -C frontend screenshots` regenerates the images above.

## API documentation

Swagger UI is served at `/api-docs` (source: `swagger/`).

## Security notes

- **Workspace sign-ups are off in the public demo** (`ALLOW_SIGNUPS=false`, also
  the production default). Only demo sandboxes have storage budgets; turn it on
  only for people you trust. Portal sign-up inside a real organization is open.
  A sandbox's portal takes sign-ups only from someone signed in to that sandbox.
- **An email address is one account across the whole deployment.** The same
  person cannot register with two organizations under one address, and a
  sign-up form's "already taken" reveals that the address has an account somewhere.
- **Email is never delivered in production.** Every message is stored in the
  organization's Outbox. By design, the admins of a real (non-demo) organization
  can therefore read members' password-reset and invitation links there, and use
  them. Do not rely on this deployment for accounts whose admins you do not trust;
  swap the `:outbox` delivery method for a real provider first.
- **Demo sandboxes** are private to the visitor, capped in number and upload size,
  and purged after 24 idle hours. Do not put anything real in one.
- **AI assist is off in the public demo** (no API key; leave `ANTHROPIC_API_KEY`
  unset there, because anyone can start a demo and spend it). Calls are limited
  per user, IP address and organization. With a key set, ticket
  text is sent to the Claude API when a staff member asks for a summary
  or a suggested reply.
- Sessions are HTTP-only cookies with CSRF protection; sign-in, demo, password and
  invitation endpoints are rate limited per client IP (see
  `lib/cloudflare_ips.rb` for how that IP is found behind proxies).
