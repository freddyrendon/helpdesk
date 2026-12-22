# Enterprise Help Desk Revamp — Design

Date: 2026-12-22 · Repo: `freddyrendon/helpdesk` · Branch: `revamp`

## Intent and the why

The current app is a 2024 bootcamp project: users sign up and file tickets (name, email,
description, status). Admins see all tickets. The goal is a **portfolio showpiece**: a recruiter or
interviewer opens a live link, clicks "Log in as Agent", and sees something that looks and behaves
like Zendesk/Linear-grade support software. "All the bells and whistles" — breadth and polish
matter more than scale.

Success = a visitor can, in under 2 minutes and without signing up, see a realistic queue, open a
ticket, reply, watch SLA timers and real-time updates, view the analytics dashboard, and switch
roles; and a reviewer reading the code sees clean architecture, authorization, tests and green CI.

## Goals

1. **Agent workspace** — ticket queue with filters (status, priority, assignee, team, tag, SLA
   state, overdue), full-text search, sort, saved views (personal + shared), bulk actions
   (assign, status, priority, tag), keyboard shortcuts (j/k navigate, `a` assign, `r` reply,
   `⌘K` command palette), pagination.
2. **Ticket detail** — conversation thread (public replies + internal notes visually distinct),
   rich-text (Markdown) composer, attachments (ActiveStorage), canned responses with
   placeholders, assignee/team/priority/status/tags side panel, requester info + their other
   tickets, activity/audit timeline (every field change, who, when), SLA countdowns (first
   response + resolution), collision indicator ("Dana is viewing / typing").
3. **Customer portal** — submit ticket (subject, category, priority, description, attachments),
   list + track own tickets, reply, CSAT rating (1–5 + comment) after resolution, knowledge base
   search with suggested articles while typing the subject.
4. **Knowledge base** — categories and Markdown articles, draft/published, public read, agent
   authoring, "was this helpful" votes.
5. **Roles & authorization** — `customer`, `agent`, `lead`, `admin`, organization-scoped
   (multi-tenant: each org is a workspace). Policy check on every endpoint (Pundit). Customers
   only ever see their own tickets and public replies.
6. **Admin console** — users & roles (invite, deactivate), teams, SLA policies per priority,
   business hours, canned responses, ticket categories/tags, automation rules (simple
   "when ticket created & category = X → assign team Y / set priority Z"), audit log viewer.
7. **Analytics dashboard** — tickets created vs resolved over time, backlog by status/agent,
   median first-response and resolution time, SLA attainment %, CSAT average, busiest hours
   heatmap. Date-range filter.
8. **Real-time** — new tickets, replies, assignments, presence push live (ActionCable).
   In-app notification center + email notifications (ActionMailer; letter_opener in dev).
9. **AI assist (optional, wow factor; local/screenshots only — off on the public demo per user)** — "Summarize thread", "Suggest reply", and auto-triage
   (suggest category/priority on create) using the Claude API. Fully hidden when
   `ANTHROPIC_API_KEY` is unset; the app must be complete without it.
10. **Demo mode — private sandboxes (user's decision).** Each visitor clicking a one-click demo
    login ("Explore as Admin / Lead / Agent / Customer") gets their **own freshly cloned copy**
    of a template demo org: ~10 agents across 3 teams, ~50 customers, ~400 tickets over the last
    90 days (dates shifted relative to "now") with realistic threads, SLA breaches, CSAT, KB.
    A role switcher in the header lets them hop between personas inside their sandbox. Sandboxes
    expire 24h after last activity and are purged by a recurring job. Cloning must be fast
    (target < 3s; bulk insert, not per-record callbacks). Sandbox orgs are invisible to each
    other and can't send email outside the app. Real (non-demo) sign-up still works.
11. **Polish** — responsive, light/dark theme, accessible (keyboard, ARIA, contrast), empty and
    loading states, toasts, optimistic updates.
12. **Engineering quality** — current stack, typed frontend, OpenAPI-documented JSON API,
    backend + frontend + E2E tests, green GitHub Actions CI, Dockerfile, deploy config,
    rewritten README with screenshots and architecture diagram.

## Non-goals

- Real inbound email ingestion (IMAP/webhook parsing), phone/chat channels, SSO/SAML, billing.
- Horizontal scale work, i18n.
- Mobile native apps.

## Anti-goals

- Security holes in a "enterprise" demo (the current app lets any logged-in user read/edit/
  delete any ticket — must be impossible after this).
- A demo that requires signing up or is empty on first visit.
- Bells that don't ring: half-built features that 500 or show placeholder text. Fewer finished
  features beat more broken ones; cut from the AI and automation goals first if time runs short.

## Constraints

- Keep the existing stack family (Rails + React, Postgres) — it's the user's existing work.
- Local machine has no modern Ruby or Postgres: dev uses `mise` for Ruby and Docker for
  Postgres. Docker is available.
- Deployment needs the user's hosting account; we ship config, the user (or Claude, with their
  go-ahead) deploys.
- Work happens on branch `revamp`; merged to `main` via a PR the user reviews.

## Approaches considered

1. **Rebuild in place on modern Rails + React (chosen).** Rails 8 API + React 19/Vite/TypeScript
   SPA in one repo. Keeps the user's stack and git history, shows full-stack depth, Rails gives
   auth, jobs, cable, storage, mail out of the box (Solid Queue/Cable — no Redis needed).
2. *Upgrade incrementally from Rails 6.1/CRA.* Rejected: almost nothing worth keeping (5 thin
   files of logic), and step-upgrading 6.1→8 plus CRA→Vite costs more than a rebuild.
3. *Switch to Next.js/TypeScript full-stack.* Rejected: throws away the Rails side of the user's
   portfolio story and re-solves what Rails provides for free.

## Decided how (Claude's calls, stated to the user)

- **Backend:** Ruby 3.4, Rails 8 (API mode + cookies for session auth), PostgreSQL 17,
  Rails 8 built-in authentication generator (session cookie, CSRF-safe), Pundit, Solid Queue,
  Solid Cable, ActiveStorage (local disk dev / S3-compatible prod), pg_search, Pagy,
  rswag (OpenAPI), RSpec + FactoryBot, `paper_trail`-style audit via own `ticket_events` table.
- **Frontend:** React 19 + Vite + TypeScript, TanStack Query (server state), TanStack Router or
  React Router 7, Tailwind CSS v4 + shadcn/ui (Radix) components, Recharts for analytics,
  cmdk for command palette, Vitest + Testing Library, Playwright E2E.
- **Repo layout:** Rails app at root, SPA in `frontend/`, built into `public/` for production;
  single deploy. `HelpDeskV2` repo is left untouched (archived suggestion only).
- **Hosting (user's decision: free tier, AI off):** Render free web service via Dockerfile +
  `render.yaml`; Solid Queue runs inside Puma (no paid worker), recurring jobs via Solid Queue's
  scheduler. Claude's call: **Neon free Postgres** instead of Render's (Render's free DB expires
  after 30 days; Neon's doesn't). Attachments stored in Postgres (`active_storage_db`) in
  production so no extra storage account is needed; 5 MB upload cap. Sign-in page tells visitors
  the first load may take ~30s (free-tier cold start). User deploys; a step-by-step DEPLOY.md is
  included.

## Calls made after builder review (Claude's, correctable)

- **Tenancy:** a user belongs to exactly one org (`users.organization_id`). Orgs are addressed by
  slug in the URL (`/o/:slug/...` for portal + KB; agent app at `/app` scoped to the user's org).
  Public sign-up creates a new org with an onboarding wizard (name, first team, SLA defaults);
  customers sign up via an org's portal. No org switcher.
- **Email in production:** no real provider. All mail is captured to an in-app **Outbox** viewer
  (admin console) so reviewers can see notification/invite emails; letter_opener in dev.
  Delivery method is swappable by env var later.
- **Existing data:** none to keep; clean schema, no migration from the 2024 app.
- **Role matrix:**

| Capability | customer | agent | lead | admin |
|---|---|---|---|---|
| Own tickets in portal, reply, CSAT | ✓ | – | – | – |
| See all org tickets, reply, internal notes | – | ✓ | ✓ | ✓ |
| Assign/bulk-update tickets | – | own + unassigned | ✓ | ✓ |
| Personal saved views | – | ✓ | ✓ | ✓ |
| Shared saved views, canned responses | – | use | create/edit | create/edit |
| KB articles | read | draft | publish | publish |
| Analytics | – | own stats | team + org | org |
| Teams, SLA, business hours, categories, automations | – | – | view | edit |
| Users & roles, audit log, outbox | – | – | view | edit |

## Core data model (sketch)

`organizations` · `users` (org, role, name, email, avatar, active) · `teams` + `team_memberships`
· `tickets` (org, number per org, subject, description, status
[new/open/pending/on_hold/solved/closed], priority [low/normal/high/urgent], category, requester,
assignee, team, due/SLA timestamps, first_responded_at, solved_at, csat) · `ticket_messages`
(ticket, author, body, internal bool) · attachments · `tags` + join · `ticket_events` (audit) ·
`sla_policies` · `business_hours` · `canned_responses` · `saved_views` · `automation_rules` ·
`kb_categories` / `kb_articles` / `article_votes` · `notifications`.

## Left to the builder

Exact component breakdown, endpoint shapes (REST under `/api/v1`), SLA business-hours math
details, chart choices, seed narrative content, AI prompt wording (use the claude-api skill and
the latest Claude model when implementing goal 9).
