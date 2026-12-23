# Enterprise Help Desk Revamp Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the 2024 Rails 6.1/CRA help desk as a polished, multi-tenant, Zendesk-grade portfolio demo with per-visitor sandboxes.

**Architecture:** Rails 8 API (cookie sessions, Pundit, Solid Queue/Cable, ActiveStorage) at the repo root serves a JSON API under `/api/v1` and, in production, the built React SPA from `public/`. The React 19 + Vite + TypeScript SPA lives in `frontend/`. Every record hangs off an `Organization`; demo visitors get a cloned sandbox organization.

**Tech Stack:** Ruby 3.4, Rails 8.0, PostgreSQL 17, Pundit, pg_search, Pagy, jbuilder, rswag, RSpec + FactoryBot; React 19, Vite 6, TypeScript, React Router 7, TanStack Query 5, Tailwind CSS 4, shadcn/ui, Recharts, cmdk, react-hook-form + zod, sonner, @rails/actioncable, Vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-enterprise-helpdesk-design.md` (read it before any task).

## Global Constraints

- Work on branch `revamp`; never push to `main`. One commit per task minimum, message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Ruby via `mise` (`.mise.toml`: `ruby = "3.4"`); Postgres 17 via `docker compose up -d db` on host port **5433** (user `helpdesk`, password `helpdesk`).
- Frontend package manager: **pnpm**. Node 22+.
- Every API endpoint lives under `/api/v1`, goes through `Api::V1::BaseController`, and calls `authorize` or `policy_scope` (enforced by `after_action :verify_authorized` / `verify_policy_scoped`).
- Every tenant query goes through `Current.organization` associations. A record from another organization returns **404**, never 403.
- Roles exactly: `customer`, `agent`, `lead`, `admin` (string enum). Ticket statuses exactly: `new open pending on_hold solved closed`. Priorities exactly: `low normal high urgent`.
- Role capabilities follow the Role matrix table in the spec verbatim.
- Customers never receive internal notes, ticket events, or other customers' data from any endpoint or cable broadcast.
- Attachments: max **5 MB** each, max 5 per message; production storage service `:db` (`active_storage_db` gem), dev/test `:local`/`:test`.
- No real email delivery anywhere: production `delivery_method = :outbox` (writes `OutboundEmail` rows); development `letter_opener_web`; test `:test`.
- AI features render only when `GET /api/v1/config` returns `ai_enabled: true` (i.e. `ENV["ANTHROPIC_API_KEY"].present?`); production deploy leaves it unset.
- Demo sandbox: expires **24h after last activity**; clone target **< 3s**.
- UI: light + dark theme, every interactive control keyboard-reachable, every list has loading/empty/error states.

## Review Focus

1. **Cross-tenant ID guessing** — a user in sandbox A requesting `/api/v1/tickets/1` that exists only in sandbox B gets 404 (pinned in Task 3 and Task 4 tests).
2. **Customer leakage** — a customer fetching their own ticket never sees internal notes, events, assignee-only fields, or cable broadcasts of notes (Task 4, Task 9).
3. **SLA outside business hours / weekends / org time zone** — an urgent ticket created Friday 16:30 America/Chicago with 240-minute first response, hours Mon–Fri 09:00–17:00, is due Monday 12:30 Chicago (30 min Friday + 210 min Monday) (Task 6).
4. **Expired or deleted sandbox while browsing** — a request whose session's org was purged returns 401 `{error: "session_expired"}` and the SPA sends the visitor to `/demo` with a toast, not a blank screen (Task 12, Task 14).
5. **Oversized or too many attachments** — a 6 MB file or a 6th file returns 422 with `"Attachments must be 5 MB or smaller"` / `"At most 5 attachments"` and the composer shows it inline (Task 8, Task 16).

---

## File Structure

```
.mise.toml  docker-compose.yml  Dockerfile  render.yaml  Procfile.dev  DEPLOY.md  README.md
app/
  controllers/application_controller.rb            # ActionController::API + cookies, SPA fallback
  controllers/concerns/authentication.rb           # Rails 8 generator, adapted for JSON
  controllers/api/v1/base_controller.rb            # Pundit, Current.organization, error JSON
  controllers/api/v1/{sessions,registrations,demo,config,me,users,teams,categories,tags,
    tickets,ticket_messages,ticket_bulk,saved_views,canned_responses,sla_policies,
    organization,automation_rules,kb_categories,kb_articles,analytics,notifications,
    outbound_emails,audit_events,ai}_controller.rb
  controllers/api/v1/portal/{tickets,messages,csat,kb}_controller.rb   # /api/v1/portal/:org_slug
  controllers/spa_controller.rb                     # serves public/index.html in prod
  models/{organization,user,session,current,team,team_membership,category,tag,tagging,
    ticket,ticket_message,ticket_event,sla_policy,canned_response,saved_view,
    automation_rule,kb_category,kb_article,article_vote,notification,outbound_email}.rb
  models/concerns/tenant_scoped.rb
  policies/*.rb                                     # one per resource
  services/{ticket_filter,ticket_updater,sla_calculator,automation_runner,
    analytics_report,sandbox_cloner,ai_assistant}.rb
  services/demo/template_builder.rb                 # builds the template org
  jobs/{sla_breach_job,sandbox_purge_job,notify_job}.rb
  channels/application_cable/connection.rb  channels/{ticket_channel,org_channel,user_channel}.rb
  mailers/ticket_mailer.rb  lib/outbox_delivery.rb
  views/api/v1/**/*.json.jbuilder
config/recurring.yml  config/routes.rb
db/seeds.rb                                         # calls Demo::TemplateBuilder
spec/{models,requests,services,policies,channels,jobs}/  spec/factories/
frontend/
  src/main.tsx  src/router.tsx
  src/lib/{api.ts,query.ts,cable.ts,format.ts,keys.ts,theme.ts}
  src/lib/types.ts                                  # TS mirrors of API JSON shapes
  src/components/ui/*                               # shadcn generated
  src/components/{AppShell,PortalShell,CommandPalette,RoleSwitcher,EmptyState,
    SlaBadge,StatusBadge,PriorityBadge,UserAvatar,MarkdownView,MarkdownEditor}.tsx
  src/features/auth/  src/features/demo/  src/features/tickets/  src/features/ticket-detail/
  src/features/portal/  src/features/kb/  src/features/admin/  src/features/analytics/
  src/features/notifications/
  e2e/*.spec.ts  playwright.config.ts
.github/workflows/ci.yml
```

The old `app/`, `config/`, `db/`, `frontend/`, `dist/`, `spec/` contents are deleted in Task 1 (git history keeps them).

---

## Phase A — Foundation (Tasks 1–2 can run in parallel)

### Task 1: Toolchain and fresh Rails 8 skeleton

**Files:**
- Delete: all old app files except `.git`, `docs/`, `README.md`, `frontend/public/helpdesk.png` (move to `docs/assets/legacy-logo.png`)
- Create: `.mise.toml`, `docker-compose.yml`, Rails 8 app at root, `.github/workflows/ci.yml`, `spec/requests/health_spec.rb`

**Interfaces:**
- Produces: `bin/rails`, `bundle exec rspec`, `GET /up` health check, `Current` (ActiveSupport::CurrentAttributes with `session`, `user`, `organization`), DB at `postgres://helpdesk:helpdesk@localhost:5433`.

- [ ] **Step 1:** Install Ruby: `brew install mise && mise use -g ruby@3.4` then `mise exec -- gem install rails -v '~> 8.0'`. Verify `mise exec -- ruby -v` prints `ruby 3.4`.
- [ ] **Step 2:** `docker-compose.yml` with service `db: postgres:17`, port `5433:5432`, env user/password/db `helpdesk`, named volume. `docker compose up -d db`; verify `docker compose exec db pg_isready` → accepting connections.
- [ ] **Step 3:** Remove old files (`git rm -r app bin config db dist frontend lib log public spec storage test tmp vendor Gemfile Gemfile.lock Rakefile config.ru package.json package-lock.json webpack.config.js .browserslistrc .rspec .ruby-version .github`), then `rails new . --api --database=postgresql --skip-test --skip-kamal --skip-thruster --force`. Keep `ActionDispatch::Cookies` + `ActionDispatch::Session::CookieStore` middleware (`config.api_only = true` plus explicit `config.middleware.use`). `database.yml` reads `DATABASE_URL`, dev default port 5433.
- [ ] **Step 4:** Gems: `pundit pg_search pagy jbuilder bcrypt solid_queue solid_cable solid_cache image_processing active_storage_db rswag-api rswag-ui`; dev/test: `rspec-rails factory_bot_rails faker shoulda-matchers rswag-specs letter_opener_web rubocop-rails-omakase`. `rails g rspec:install`.
- [ ] **Step 5: Failing test** `spec/requests/health_spec.rb`: `get "/up"` → `expect(response).to have_http_status(:ok)`. Run `bundle exec rspec` — fails until DB created; `bin/rails db:prepare`, rerun → PASS.
- [ ] **Step 6:** `.github/workflows/ci.yml`: jobs `backend` (postgres:17 service, ruby/setup-ruby with `.mise.toml`'s version, `bin/rails db:prepare`, `bundle exec rspec`, `bundle exec rubocop`) and `frontend` (pnpm, `pnpm -C frontend install --frozen-lockfile`, `lint`, `typecheck`, `test`, `build`). Frontend job may be a stub until Task 2 lands.
- [ ] **Step 7: Commit** `chore: replace legacy app with Rails 8 API skeleton`.

### Task 2: Frontend skeleton

**Files:** Create `frontend/` (Vite react-ts), `frontend/src/{main.tsx,router.tsx}`, `src/lib/{api.ts,query.ts,theme.ts,types.ts}`, `src/components/{AppShell,PortalShell,EmptyState}.tsx`, `src/components/ui/*`.

**Interfaces:**
- Produces:
  - `api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T>` — prefixes `/api/v1`, sends `credentials: "include"`, `X-CSRF-Token` from `meta`/cookie `CSRF-TOKEN`, throws `ApiError { status: number; body: unknown; message: string }`. On 401 with `body.error === "session_expired"` dispatches `window` event `helpdesk:session-expired`.
  - `queryClient` (TanStack, `staleTime: 30_000`), `useTheme(): { theme: "light"|"dark"|"system"; setTheme }`.
  - `AppShell` (sidebar nav: Tickets, Dashboard, Knowledge base, Admin; header slot for `RoleSwitcher`, notifications bell, theme toggle, `⌘K` hint) and `PortalShell` (org-branded header) with `<Outlet/>`.
  - Route tree in `router.tsx`: `/login`, `/signup`, `/demo`, `/app/tickets`, `/app/tickets/:number`, `/app/dashboard`, `/app/kb`, `/app/kb/:id`, `/app/admin/:section`, `/app/notifications`, `/o/:slug`, `/o/:slug/tickets/new`, `/o/:slug/tickets/:number`, `/o/:slug/kb`, `/o/:slug/kb/:articleSlug`. Feature tasks replace placeholder elements.
- [ ] **Step 1:** `pnpm create vite frontend --template react-ts`; add deps from Tech Stack; Tailwind 4 via `@tailwindcss/vite`; `pnpm dlx shadcn@latest init` then add `button input textarea select dropdown-menu dialog sheet popover command tooltip badge avatar tabs table checkbox card separator skeleton sonner toggle-group calendar`.
- [ ] **Step 2:** `vite.config.ts` proxies `/api`, `/cable`, `/rails` to `http://localhost:3000`; `build.outDir = "../public"`, `emptyOutDir` true but preserve nothing else (public/ holds only the SPA).
- [ ] **Step 3: Failing test** `src/lib/api.test.ts`: mock `fetch` → 401 `{error:"session_expired"}`; expect `api("/me")` rejects with `ApiError` status 401 and a `helpdesk:session-expired` event fired; 200 JSON resolves parsed body; request sent to `/api/v1/me` with `credentials: "include"`. Run `pnpm -C frontend test` → FAIL.
- [ ] **Step 4:** Implement `api.ts`; rerun → PASS.
- [ ] **Step 5:** Scripts `dev build test lint typecheck`; `pnpm -C frontend build` succeeds; theme toggle persists to `localStorage["theme"]`.
- [ ] **Step 6: Commit** `feat(frontend): Vite React TS skeleton with shell, router, api client`.

---

## Phase B — Core backend (Task 3 first, then 4; 5–11 parallel after 4)

### Task 3: Organizations, users, auth, Pundit base

**Files:** models `organization user session current`; concern `tenant_scoped.rb`; `authentication.rb`; `Api::V1::{Base,Sessions,Registrations,Me,Users,Config}Controller`; policies `application_policy user_policy`; specs `spec/requests/api/v1/{sessions,registrations,users}_spec.rb`, `spec/policies/user_policy_spec.rb`.

**Interfaces:**
- Produces:
  - `Organization(name, slug:uniq, time_zone default "America/Chicago", business_hours jsonb default {"mon"=>["09:00","17:00"],… "fri"=>…}, sandbox:bool, template:bool, last_active_at, brand_color)`.
  - `User(organization_id, name, email:citext uniq global, password_digest, role enum, active:bool default true, avatar_color, title)`; `has_secure_password`; `User#staff?` (agent|lead|admin), `#lead_or_admin?`.
  - `Session(user_id, ip_address, user_agent)`; `Current.user`, `Current.organization`.
  - `TenantScoped` concern: `belongs_to :organization`; default-scope-free; validation that associated records share the org.
  - `Api::V1::BaseController`: `include Pundit::Authorization, Authentication`; `rescue_from ActiveRecord::RecordNotFound → 404 {error:"not_found"}`, `Pundit::NotAuthorizedError → 403 {error:"forbidden"}`, `ActiveRecord::RecordInvalid → 422 {errors: [...]}`; touches `organization.last_active_at` at most once per minute; returns 401 `{error:"session_expired"}` when session cookie references a missing session/org, else 401 `{error:"unauthenticated"}`.
  - Routes: `POST /session {email,password}`, `DELETE /session`, `POST /registrations {organization_name, name, email, password}` (creates org with slug from name + admin user + default SLA policies via `Organization#install_defaults!`), `POST /portal/:org_slug/registrations` (customer), `GET /me` → `{user, organization, abilities}` where `abilities` is a hash of booleans from the role matrix (`manage_settings, view_settings, publish_kb, view_org_analytics, bulk_assign_any, manage_shared_views`), `GET /config` → `{ai_enabled, demo_enabled: true}`, `GET/POST/PATCH /users` (admin edits; lead views), `PATCH /users/:id/deactivate`.
- [ ] **Step 1: Failing tests:** sign-in with correct password → 200 and `Set-Cookie` session; wrong password → 401; deactivated user → 401; registration creates org `slug` "acme-corp" for "Acme Corp" (collision → "acme-corp-2"); `GET /users/:id` for user in another org → 404; agent `PATCH /users/:id` → 403; admin can change role; admin cannot demote themself if last admin → 422 `"Organization needs at least one admin"`; `GET /me` abilities for `lead` = `{manage_settings:false, view_settings:true, publish_kb:true, view_org_analytics:true, bulk_assign_any:true, manage_shared_views:true}`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement (use `rails g authentication` then adapt to JSON + cookie). **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** `feat: organizations, users, cookie auth, Pundit base`.

### Task 4: Tickets, messages, events, filtering, bulk

**Files:** models `ticket ticket_message ticket_event category tag tagging team team_membership`; services `ticket_filter.rb ticket_updater.rb`; controllers `tickets ticket_messages ticket_bulk teams categories tags`; policies `ticket_policy ticket_message_policy team_policy`; jbuilder views; specs for each.

**Interfaces:**
- Consumes: Task 3 `Current`, `BaseController`, `User#staff?`.
- Produces:
  - `Ticket(organization_id, number:int uniq per org, subject, description, status, priority, channel enum web|email|phone|chat, category_id, requester_id, assignee_id, team_id, sla_policy_id, first_response_due_at, resolution_due_at, first_responded_at, solved_at, closed_at, csat_score 1..5, csat_comment, last_activity_at)`; `number` assigned via `organizations.ticket_sequence` row lock; `pg_search_scope :search` over subject, description, messages.body, requester name/email.
  - `TicketMessage(ticket_id, author_id, body, internal:bool, ai_generated:bool)`; public staff reply on a ticket with null `first_responded_at` sets it; customer reply on `pending`/`solved` reopens to `open`.
  - `TicketEvent(ticket_id, actor_id null, action string, data jsonb)`; actions: `created status_changed priority_changed assigned team_changed tagged untagged category_changed commented noted sla_breached automation_applied csat_submitted`.
  - `TicketUpdater.new(ticket, actor:).call(attrs) → Ticket` — single path for all field changes; writes one event per changed field, stamps `solved_at`/`closed_at`, then calls every hook in `TicketUpdater.hooks` (array of callables `->(ticket, events, actor) {}`); also `TicketUpdater.create(org, attrs, actor:)` for new tickets. Tasks 6 (SLA), 7 (automations) and 9 (notify + broadcast) each register their hook in their own `config/initializers/ticket_hooks_<name>.rb` so parallel tasks never edit the same file. `TicketMessage` creation goes through `TicketUpdater#add_message(body:, internal:, attachments:)` and fires the same hooks.
  - `TicketFilter.new(scope, params).call → relation`; params: `status[] priority[] assignee_id (id|"me"|"none") team_id category_id tag q sla (breached|due_soon|ok) requester_id created_from created_to sort (updated_desc|created_desc|priority_desc|due_asc)`; paginated with Pagy, `per_page` default 25 max 100; response `{tickets:[…], meta:{page, pages, count}}`.
  - Endpoints: `GET/POST /tickets`, `GET/PATCH /tickets/:number`, `GET/POST /tickets/:number/messages`, `GET /tickets/:number/events`, `POST /tickets/bulk {numbers:[], changes:{status?, priority?, assignee_id?, team_id?, add_tags?, remove_tags?}}` → `{updated: n, failed: [{number, error}]}`, `GET/POST/PATCH/DELETE /teams /categories /tags`.
  - Ticket JSON (`_ticket.json.jbuilder`): `number subject status priority channel category{id,name,color} requester{id,name,email,avatar_color} assignee{…}|null team{id,name}|null tags[] sla{first_response_due_at, resolution_due_at, state: "ok"|"due_soon"|"breached"|"met"} created_at updated_at last_activity_at csat_score message_count`.
- [ ] **Step 1: Failing tests:** numbering per org starts at 1001 and is independent across orgs; customer `GET /tickets` returns only own tickets; customer `GET /tickets/:number/messages` excludes `internal:true`; customer `GET /tickets/:number/events` → 403; ticket number of another org → 404; `PATCH` status open→solved writes `status_changed` event with `data {"from":"open","to":"solved"}` and sets `solved_at`; agent bulk-assigning a ticket assigned to someone else → that number in `failed` with `"forbidden"`, lead succeeds; `q=printer` finds a ticket whose only match is in a message body; `sla=breached` filter; customer reply to `solved` ticket → `open`; first public staff reply sets `first_responded_at`, an internal note does not.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Add rswag spec `spec/requests/api/v1/tickets_swagger_spec.rb` for index/show/create/update; `rake rswag:specs:swaggerize` emits `swagger/v1/swagger.yaml`; mount UI at `/api-docs`.
- [ ] **Step 6: Commit** `feat: tickets, threaded messages, audit events, filters, bulk actions`.

### Task 5: Saved views and canned responses

**Files:** models `saved_view canned_response`; controllers + policies + specs.

**Interfaces:**
- Produces: `SavedView(organization_id, user_id null when shared, name, filters jsonb (TicketFilter params), shared:bool, position, icon)`; `GET/POST/PATCH/DELETE /saved_views` returns personal + shared ordered by `shared desc, position`. `CannedResponse(organization_id, user_id, title, body, shared:bool)`; `POST /canned_responses/:id/render {ticket_number}` → `{body}` with placeholders `{{requester.name}} {{requester.first_name}} {{ticket.number}} {{agent.name}} {{organization.name}}` substituted; unknown placeholders left as-is.
- [ ] **Step 1: Failing tests:** agent creating `shared:true` view → 403, lead → 201; agent sees shared + own, not another agent's personal views; render substitutes `{{requester.first_name}}` → "Maria" for "Maria Lopez".
- [ ] **Step 2–4:** FAIL → implement → PASS. Template org seeds 5 default shared views: "My open tickets", "Unassigned", "Urgent", "Breaching soon", "Recently solved" (added in Task 12).
- [ ] **Step 5: Commit** `feat: saved views and canned responses`.

### Task 6: SLA engine

**Files:** `app/models/sla_policy.rb`, `app/services/sla_calculator.rb`, `app/jobs/sla_breach_job.rb`, `config/recurring.yml`, `Api::V1::SlaPoliciesController`, `OrganizationController` (`GET/PATCH /organization` for name, brand_color, time_zone, business_hours), specs.

**Interfaces:**
- Consumes: Task 4 `TicketUpdater` hook, `TicketEvent`.
- Produces: `SlaPolicy(organization_id, priority uniq per org, first_response_minutes, resolution_minutes)`; defaults from `Organization#install_defaults!`: urgent 60/240, high 240/1440, normal 480/2880, low 1440/5760 (business minutes). `SlaCalculator.add_business_minutes(org, from_time, minutes) → Time`; `SlaCalculator.apply!(ticket)` sets due dates on create and on priority change (recomputed from `created_at`); `SlaCalculator.state(ticket, now: Time.current) → "ok"|"due_soon"|"breached"|"met"` (`due_soon` = < 25% of window left or < 60 minutes). `SlaBreachJob` every 5 minutes writes one `sla_breached` event per ticket per breach kind (idempotent) and notifies assignee + leads.
- [ ] **Step 1: Failing tests:** Review Focus #3 case exactly (Fri 2026-12-18 16:30 America/Chicago + 240 → Mon 2026-12-21 12:30 Chicago); start before hours (Mon 07:00 + 60 → Mon 10:00); weekday with empty hours (`"sat"=>nil`) skipped; priority change normal→urgent recomputes; responded ticket state `met`; breach job twice → one event.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** `feat: business-hours SLA engine with breach detection`.

### Task 7: Automation rules

**Files:** `app/models/automation_rule.rb`, `app/services/automation_runner.rb`, controller, policy, specs.

**Interfaces:**
- Consumes: `TicketUpdater` (call with `actor: nil`).
- Produces: `AutomationRule(organization_id, name, active, trigger "ticket_created"|"ticket_updated", conditions jsonb [{field, operator, value}], actions jsonb [{type, value}], position)`. Condition fields: `category_id priority channel subject description requester_email`; operators: `eq neq contains in`. Action types: `set_priority set_team set_assignee add_tag set_status`. `AutomationRunner.run(ticket, trigger)` runs active rules by `position`, all conditions AND, writes `automation_applied` event `{rule_id, rule_name}`; rule actions never re-trigger rules (guard via `Current.automation_depth`).
- [ ] **Step 1: Failing tests:** rule "category=Billing → team Finance, add_tag billing" applied on create; `contains` is case-insensitive; inactive rule ignored; rule setting priority does not cause infinite loop; lead `POST /automation_rules` → 403, admin → 201.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat: automation rules engine`.

### Task 8: Attachments

**Files:** `TicketMessage has_many_attached :attachments`; `config/storage.yml` (`db` service); validation in `ticket_message.rb`; `Api::V1::AttachmentsController#show` (authorized redirect/stream); specs.

**Interfaces:**
- Produces: messages endpoint accepts `multipart/form-data` (`body`, `internal`, `attachments[]`); message JSON includes `attachments: [{id, filename, byte_size, content_type, url}]` where `url = /api/v1/attachments/:id` (policy checks ticket access; customers can't fetch attachments of internal notes).
- [ ] **Step 1: Failing tests:** Review Focus #5 errors exactly; customer fetching attachment of internal note → 404; allowed types images, pdf, txt, csv, log, zip, docx, xlsx else 422 `"File type not allowed"`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat: message attachments with limits`.

### Task 9: Notifications, email outbox, real-time

**Files:** models `notification outbound_email`; `lib/outbox_delivery.rb`; `app/mailers/ticket_mailer.rb` + views; `app/jobs/notify_job.rb`; channels `ticket_channel org_channel user_channel`, `application_cable/connection.rb`; controllers `notifications outbound_emails`; specs incl. `spec/channels/*`.

**Interfaces:**
- Consumes: Task 4 hooks.
- Produces:
  - `Notification(user_id, ticket_id, kind "assigned"|"mentioned"|"replied"|"sla_breached"|"new_ticket", read_at, data jsonb)`; `GET /notifications` (unread first, 50), `POST /notifications/read {ids|all:true}`.
  - `NotifyJob.perform_later(ticket_id, event_id)`: recipients — assignee (if not actor), requester for public replies/status solved (email only), team members for unassigned new tickets. Creates `Notification` + `TicketMailer` email.
  - `OutboundEmail(organization_id, to, subject, html_body, text_body, mailer_action, created_at)`; `OutboxDelivery` registered as `:outbox`; `GET /outbound_emails` admin/lead.
  - Cable: connection identifies `current_user` from session cookie. `OrgChannel` (staff only) streams `org:<id>` with `{type:"ticket.updated", ticket:<ticket json>}` / `ticket.created`. `TicketChannel(number)` streams messages; staff stream `ticket:<id>:staff` (includes notes, events), customers stream `ticket:<id>:public`; `perform("presence", {state: "viewing"|"typing"|"left"})` rebroadcasts `{type:"presence", user:{id,name,avatar_color}, state}` to staff stream only. `UserChannel` streams `user:<id>` notifications.
- [ ] **Step 1: Failing tests:** assigning ticket to Dana creates one `assigned` notification for Dana, none for actor; public reply produces `OutboundEmail` to requester in production-like delivery config; internal note broadcast goes to staff stream only (`have_broadcasted_to("ticket:#{id}:public")` is false); customer subscribing to another customer's ticket channel is rejected.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat: notifications, email outbox, live updates`.

### Task 10: Knowledge base, public portal, CSAT

**Files:** models `kb_category kb_article article_vote`; controllers `kb_categories kb_articles`, `portal/{tickets,messages,csat,kb}`; policies; specs.

**Interfaces:**
- Produces:
  - `KbCategory(organization_id, name, slug, description, position, icon)`; `KbArticle(organization_id, kb_category_id, author_id, title, slug uniq per org, body markdown, status draft|published, published_at, helpful_count, not_helpful_count, view_count)`; `pg_search_scope :search` (title weighted A, body B).
  - Staff: `GET/POST/PATCH/DELETE /kb_articles` (agent may create/edit drafts; publishing requires `publish_kb`), `/kb_categories` (lead+).
  - Public (no auth): `GET /portal/:org_slug` → `{organization{name,slug,brand_color}, categories:[…with article counts]}`, `GET /portal/:org_slug/kb?q=` (published only), `GET /portal/:org_slug/kb/:article_slug` (increments `view_count`), `POST /portal/:org_slug/kb/:article_slug/vote {helpful:bool}` (one per `voter_key` = signed cookie id), `GET /portal/:org_slug/kb/suggest?q=` → top 5 titles for subject-as-you-type.
  - Customer (auth, own org only): `GET/POST /portal/:org_slug/tickets`, `GET /portal/:org_slug/tickets/:number`, `POST …/messages`, `POST …/csat {score 1..5, comment}` only when status `solved|closed`, once → `csat_submitted` event.
- [ ] **Step 1: Failing tests:** draft article not served publicly (404); agent publishing → 403, lead → 200; vote twice same cookie → counted once; CSAT on `open` ticket → 422 `"Ticket must be solved to rate"`; CSAT twice → 422; customer of org A hitting `/portal/org-b/tickets` → 404.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat: knowledge base, customer portal, CSAT`.

### Task 11: Analytics and audit log API

**Files:** `app/services/analytics_report.rb`, `Api::V1::AnalyticsController`, `Api::V1::AuditEventsController`, specs.

**Interfaces:**
- Produces: `GET /analytics?from=YYYY-MM-DD&to=YYYY-MM-DD&team_id=&agent_id=` (default last 30 days, org time zone) → `{summary:{created, solved, backlog, median_first_response_minutes, median_resolution_minutes, sla_attainment_pct, csat_avg, csat_responses}, series:{daily:[{date, created, solved}]}, backlog_by_status:[{status,count}], by_agent:[{agent:{id,name}, assigned, solved, median_first_response_minutes, csat_avg}], heatmap:[{dow 0-6, hour 0-23, count}], by_category:[{category, count}]}`. Agents may only request `agent_id=me` (forced); leads/admins anything. Medians via `percentile_cont(0.5)` in SQL. `GET /audit_events?actor_id=&action=&page=` (lead view, admin) over `ticket_events` joined to tickets, JSON `{events:[{id, action, data, created_at, actor{id,name}|null, ticket{number,subject}}], meta}`. The audit viewer lists ticket events only; settings changes are not audited (keeps scope down).
- [ ] **Step 1: Failing tests:** with fixtures of 3 tickets (first responses 30, 60, 90 min) median = 60; sla_attainment_pct = met / (met + breached) × 100 rounded 1 decimal; agent requesting `agent_id` of another agent gets own data; date range honors org time zone at day boundaries.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat: analytics and audit log endpoints`.

### Task 12: Demo template, sandbox cloner, demo login

**Files:** `app/services/demo/template_builder.rb`, `app/services/sandbox_cloner.rb`, `app/jobs/sandbox_purge_job.rb`, `Api::V1::DemoController`, `db/seeds.rb`, `lib/tasks/demo.rake`, specs.

**Interfaces:**
- Consumes: every model above.
- Produces:
  - `Demo::TemplateBuilder.call → Organization` (idempotent; `template:true`, slug `acme-demo`): org "Acme Cloud" (SaaS company), teams Support/Billing/Engineering Escalations, ~10 staff (1 admin "Alex Morgan", 2 leads, 7 agents) with titles + avatar colors, ~50 customers, ~400 tickets over 90 days with 1–8 message threads (hand-written templates per category: login issues, billing disputes, API errors, feature requests, outages), realistic status mix (≈60% solved/closed, 25% open/pending, 10% new, 5% on_hold), ≈12% SLA breaches, CSAT on ≈40% of solved (avg ≈4.3), 4 KB categories × 4–6 articles, 8 canned responses, 3 automation rules, 5 shared saved views, notifications for the demo agent. Times stored relative: builder stores `created_at` offsets; Faker seeded `Faker::Config.random = Random.new(42)` for stable data.
  - `SandboxCloner.call(template: Organization) → Organization` — copies every org-scoped table via `INSERT … SELECT` with id remapping (temp mapping tables or `jsonb` maps), shifts all timestamps so the newest template ticket lands at `now - 5 minutes`, rewrites user emails `local+sb<6-hex>@domain`, sets `sandbox:true, last_active_at: now`, slug `acme-<6-hex>`; attachments are re-linked to the same blobs (new `active_storage_attachments` rows, shared blobs).
  - `POST /demo {role: "admin"|"lead"|"agent"|"customer"}` → creates sandbox (or reuses the visitor's current sandbox if their session's org is a live sandbox), signs in as the persona (admin Alex Morgan, lead "Priya Shah", agent "Dana Kim", customer "Maria Lopez"), returns `/me` payload. `POST /demo/switch {role}` switches persona within the same sandbox. 
  - `SandboxPurgeJob` hourly: destroys sandbox orgs with `last_active_at < 24.hours.ago` (delete in dependency order with `delete_all`, then orphaned blobs are left — template blobs shared).
  - `bin/rails demo:rebuild` rebuilds template.
- [ ] **Step 1: Failing tests:** cloned org has same ticket/message/event counts as template; no row in clone references a template id (check `tickets.requester_id`, `messages.author_id`, `taggings`, `team_memberships`, `saved_views.user_id`); newest ticket `created_at` within 10 minutes of now; clone wall time < 3s on full template (`expect { … }.to perform_under(3).sec` via rspec-benchmark, tagged `:slow`, run in CI); `POST /demo/switch` keeps org id; purge job deletes stale sandbox, keeps template and fresh sandboxes; session pointing at purged org → 401 `session_expired` (Review Focus #4).
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat: demo template and per-visitor sandboxes`.

### Task 13: AI assist (gated)

**Files:** `app/services/ai_assistant.rb`, `Api::V1::AiController`, specs with stubbed client.

**Interfaces:**
- Produces: `POST /tickets/:number/ai/summary` → `{summary}`; `POST /tickets/:number/ai/suggest_reply` → `{body}` (inserted into composer, message saved with `ai_generated:true` if sent unchanged-flag passed by client); `POST /ai/triage {subject, description}` → `{category_id, priority, confidence}`. All 404 when `ai_enabled` false. Staff only. Rate limit 20 calls/user/hour (`rate_limit` Rails 8 controller macro).
- [ ] **Step 0:** Load the `claude-api` skill and read current docs; use the official `anthropic` Ruby gem and the latest Sonnet-class model ID from the docs.
- [ ] **Step 1: Failing tests:** with key unset → 404; customer → 403; stubbed response flows into JSON; 21st call in an hour → 429.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat: optional Claude-powered summaries, reply suggestions, triage`.

---

## Phase C — Frontend features (after Task 2; each needs its backend task merged; 14 first, then 15–21 parallel)

Shared frontend conventions for every task below: data via TanStack Query hooks in `features/<x>/api.ts` (`useTickets(filters)`, etc.) with query keys from `src/lib/keys.ts`; forms with react-hook-form + zod; mutations toast via sonner and invalidate keys; components tested with Vitest + Testing Library + `msw` handlers in `src/test/handlers.ts`.

### Task 14: Auth, demo landing, role switcher, command palette

**Files:** `features/auth/{LoginPage,SignupPage,useMe}.tsx`, `features/demo/DemoPage.tsx`, `components/{RoleSwitcher,CommandPalette}.tsx`, `src/lib/cable.ts`, tests.

**Interfaces:**
- Consumes: Task 3, 12 endpoints.
- Produces: `useMe(): { me: Me | undefined; isLoading; can(ability: keyof Abilities): boolean }`; `RequireStaff`/`RequireCustomer` route guards; `cable` singleton `subscribe(channel, params, onMessage) → unsubscribe`; `registerCommand({id, label, shortcut?, run})` for the palette.
- `/demo` (also the `/` landing): headline, 4 persona cards (Admin, Lead, Agent, Customer) each with a one-line "what you'll see", "first load may take ~30s on the free tier" note, links to GitHub + API docs. Clicking a card → `POST /demo` → navigates to `/app/tickets` (staff) or `/o/:slug` (customer).
- [ ] **Step 1: Failing tests:** clicking "Agent" posts `{role:"agent"}` and navigates to `/app/tickets`; `helpdesk:session-expired` event navigates to `/demo` and shows toast "Your demo session expired — here's a fresh one"; RoleSwitcher lists 4 personas and calls `/demo/switch`; `⌘K` opens palette.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(frontend): auth, demo landing, role switcher, command palette`.

### Task 15: Ticket queue

**Files:** `features/tickets/{QueuePage,TicketTable,FilterBar,SavedViewsSidebar,BulkBar,NewTicketDialog,api}.tsx`, `src/lib/keys.ts` shortcuts hook, tests.

**Interfaces:** Consumes Tasks 4, 5, 9 (OrgChannel). URL is the source of truth for filters (`?status=open&priority=urgent&view=12&page=2`).
- Layout: left saved-views sidebar with counts; filter bar (status, priority, assignee, team, category, tag, SLA, date range, search); dense table (checkbox, #number, subject + requester, status badge, priority badge, assignee avatar, SLA badge with live countdown, updated relative time); selecting rows shows BulkBar (assign, status, priority, tags). "Save view" from current filters.
- Keyboard: `j/k` move, `Enter` open, `x` select, `a` assign-to-me, `c` new ticket, `/` focus search, `?` shortcut help dialog.
- Live: `ticket.created`/`ticket.updated` patch the cache in place; new tickets show a "3 new tickets" pill instead of reordering under the cursor.
- [ ] **Step 1: Failing tests:** changing status filter updates URL and query; bulk "Assign to me" sends `/tickets/bulk` and shows toast "Updated 3 tickets" or partial failure "Updated 2, 1 failed"; `j` then `Enter` navigates to second ticket; empty view shows EmptyState with "Clear filters".
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(frontend): ticket queue with views, filters, bulk, shortcuts`.

### Task 16: Ticket detail

**Files:** `features/ticket-detail/{TicketPage,Thread,MessageItem,Composer,PropertiesPanel,RequesterCard,ActivityTimeline,PresenceBar,AiActions,api}.tsx`, `components/{MarkdownView,MarkdownEditor,SlaBadge}.tsx`, tests.

**Interfaces:** Consumes Tasks 4–9, 13. 
- Three columns: thread (messages + interleaved events toggle), composer at bottom with tabs "Public reply" / "Internal note" (note styled amber), Markdown with preview, canned-response picker (`#` trigger), attachment dropzone (client-side 5 MB / 5-file checks mirroring server), "Send and set status ▾" split button; right panel: status, priority, assignee, team, category, tags (inline editable, optimistic), SLA timers, requester card + their other tickets, CSAT if present. Presence avatars "Dana is viewing/typing". AI buttons ("Summarize", "Suggest reply") only when `config.ai_enabled`.
- Shortcuts: `r` reply, `n` note, `⌘Enter` send, `Esc` back to queue.
- [ ] **Step 1: Failing tests:** selecting "Internal note" posts `internal:true`; 6 MB file shows "Attachments must be 5 MB or smaller" before upload; status change optimistic then rolled back with toast on 422; AI buttons absent when `ai_enabled:false`; presence message renders "Priya is typing…".
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(frontend): ticket detail workspace`.

### Task 17: Customer portal and public KB

**Files:** `features/portal/{PortalHome,MyTickets,NewTicketPage,PortalTicketPage,CsatForm,api}.tsx`, `features/kb/{PublicKbHome,PublicArticle,ArticleSuggestions}.tsx`, tests.

**Interfaces:** Consumes Task 10. Branded with org `brand_color`.
- Portal home: search the help center, category cards, "Submit a request", "My requests". New ticket: subject field shows live article suggestions ("These articles might help"); category, priority (low/normal/high only for customers), description, attachments. Ticket page: public thread, reply box, status pill, CSAT stars when solved.
- [ ] **Step 1: Failing tests:** typing subject "reset password" shows suggestions from `/kb/suggest`; CSAT form hidden while open, shown when solved, thanks state after submit; customer cannot choose "urgent".
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(frontend): customer portal, help center, CSAT`.

### Task 18: KB authoring (staff)

**Files:** `features/kb/{KbAdminList,ArticleEditor,api}.tsx`, tests.
- List with status filter, helpful %, views; editor with Markdown split preview, category, slug, Save draft / Publish (Publish disabled with tooltip "Leads and admins can publish" when `!can("publish_kb")`).
- [ ] **Step 1: Failing tests:** agent sees disabled Publish; lead publishing calls PATCH with `status:"published"`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(frontend): knowledge base authoring`.

### Task 19: Admin console

**Files:** `features/admin/{AdminLayout,UsersSection,TeamsSection,SlaSection,BusinessHoursSection,CategoriesTagsSection,CannedSection,AutomationsSection,AuditSection,OutboxSection,OrganizationSection,api}.tsx`, tests.
- Sections at `/app/admin/:section`: organization (name, brand color, time zone), users (table, invite dialog → creates user + outbox email with temp password, role select, deactivate), teams (members multi-select), SLA (4 priority rows, minutes inputs shown as h/m), business hours (7 day rows, closed toggle), categories & tags, canned responses, automations (rule builder: condition rows field/operator/value, action rows, drag to reorder), audit log (filterable table), outbox (list + rendered HTML preview in sandboxed iframe). Leads see everything read-only (inputs disabled, banner "View only — admins can change settings").
- [ ] **Step 1: Failing tests:** lead sees read-only banner and disabled inputs; automation builder serializes to the Task 7 JSON shape; SLA "4h" input sends `240`; outbox preview renders inside `iframe[sandbox]`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(frontend): admin console`.

### Task 20: Analytics dashboard

**Files:** `features/analytics/{DashboardPage,KpiTiles,VolumeChart,BacklogChart,AgentTable,Heatmap,CategoryChart,api}.tsx`, tests.
- Load the `dataviz` skill before building. Date range picker (7/30/90 days, custom), team filter (lead/admin). KPI tiles: created, solved, backlog, median first response, median resolution, SLA attainment, CSAT. Charts: created vs solved line, backlog by status bar, busiest-hours heatmap, by-category bar, agent leaderboard table. Agents see "My performance" variant.
- [ ] **Step 1: Failing tests:** KPI formats `95` minutes as "1h 35m" and `sla_attainment_pct 91.4` as "91.4%"; changing range refetches with `from/to`; agent view hides team filter.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(frontend): analytics dashboard`.

### Task 21: Notification center

**Files:** `features/notifications/{Bell,NotificationList,NotificationsPage,api}.tsx`, tests.
- Bell with unread count (UserChannel live), popover list, "Mark all read", click → ticket; full page at `/app/notifications`. Toast for `assigned` and `sla_breached` arriving live.
- [ ] **Step 1: Failing tests:** cable message increments badge; "Mark all read" posts `{all:true}` and zeroes badge.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5: Commit** `feat(frontend): notification center`.

---

## Phase D — Ship (after all above)

### Task 22: Production build, E2E, deploy config, docs

**Files:** `app/controllers/spa_controller.rb` + catch-all route (non-`/api`, non-`/cable`, non-`/rails`, HTML only), `Dockerfile` (multi-stage: node builds `frontend` → `public/`; ruby runtime; runs `bin/rails db:prepare && bin/rails demo:rebuild_if_missing && bundle exec puma` with `SOLID_QUEUE_IN_PUMA=1`), `render.yaml` (free web service, env `DATABASE_URL` from Neon, `RAILS_MASTER_KEY`, `SECRET_KEY_BASE`), `DEPLOY.md` (Neon signup → copy URL → Render blueprint → env vars → first deploy → verify), `README.md` rewrite (hero screenshot, live demo link placeholder, feature list, architecture mermaid diagram, tech stack, local setup in 5 commands, testing, API docs link), `frontend/e2e/*.spec.ts`, `frontend/playwright.config.ts` (webServer: `bin/rails s` with built SPA against test DB seeded via `demo:rebuild`), `docs/screenshots/*.png`, CI E2E job.

- [ ] **Step 1: E2E specs:** `demo-agent.spec.ts` (Explore as Agent → queue shows tickets → open one → send internal note → appears), `demo-customer.spec.ts` (Explore as Customer → submit ticket with suggestion shown → ticket page), `sandbox-isolation.spec.ts` (two browser contexts, admin in A renames org, B unaffected), `realtime.spec.ts` (agent context sees customer's reply without reload), `admin-readonly.spec.ts` (lead sees view-only banner).
- [ ] **Step 2:** Run `pnpm -C frontend e2e` → all PASS.
- [ ] **Step 3:** `docker build -t helpdesk . && docker run` against local DB; `curl localhost:3000/up` → 200 and `/demo` serves HTML.
- [ ] **Step 4:** Capture screenshots (queue light+dark, ticket detail, dashboard, portal, admin) with Playwright into `docs/screenshots/`.
- [ ] **Step 5:** Push branch, CI green on all jobs; open PR `revamp → main` for the user (do not merge).
- [ ] **Step 6: Commit** `chore: production build, e2e suite, deploy config, docs`.
