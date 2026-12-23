# Revamp notes: decisions and known minor issues

Written at the end of the build (2026-12-22). Every judgment call made during the build, and every small issue reviewers found but left for later. Review these and rework anything you disagree with.

## Rulings (decisions made on your behalf)

- | 2↔22 | vite outDir ../public emptyOutDir | Rails API public/ only holds robots.txt etc | Ruling: OK, SPA owns public/ — low cost |
- | 3↔6 | Organization#install_defaults! creates SLA policies but SlaPolicy model is Task 6 | conflict | Ruling: Task 3 defines install_defaults! (default categories General/Billing/Technical); Task 6 extends it with SLA defaults — cost: small edit |
- | 4↔6 | ticket JSON sla.state, sla filter | needs SlaCalculator | Ruling: Task 4 computes state from due-date columns inline (ok/breached/met/due_soon by simple rule) in Ticket#sla_state; Task 6 replaces body with SlaCalculator.state — cost: small |
- | 12↔22 | demo:rebuild_if_missing used by 22, not defined in 12 | gap | Ruling: Task 12 defines demo:rebuild_if_missing too |
- | 12 | rspec-benchmark gem not in Task 1 gem list | gap | Ruling: Task 12 adds rspec-benchmark (test group) |
- | 2↔14-21 | msw used by frontend tests; not in deps | gap | Ruling: Task 2 adds msw + src/test/handlers.ts + setup |
- | 2↔15 | src/lib/keys.ts = query keys (2) vs shortcuts hook (15) | conflict | Ruling: keys.ts = query keys only; shortcuts hook lives in src/lib/shortcuts.ts, created in Task 14 (useShortcut(key, handler, opts)) |
- | 3 | users.email citext | needs extension | Ruling: enable citext in Task 3 migration |
- Ruling: Rails 8.1 instead of 8.0 (8.0 EOL 2026-11-07) — spec says "Rails 8", 8.1 satisfies it — cost if wrong: trivial.
- Ruling: keep pagy 43.x (new API); later implementers must read its README, not assume 9.x API — cost: minor.
- Ruling: commit trailers use each agent's own model attribution — accurate attribution — cost: none
- Ruling: keep Vite 6 (plan-specified, works); bundle >500kB → lazy-load routes in Task 22 — cost: minor.
- Ruling: global-unique email enumeration on sign-up accepted for demo — cost: low (portfolio). Note Task 22: rate limiting needs Solid Cache in prod; port 3000 is taken by an unrelated local node process.
- Ruling: T4 search → stored tsvector + GIN, org-scoped (pre-review fix) — sandboxes multiply rows — cost: small.
- Ruling: plan's SLA example was wrong (controller arithmetic error); corrected to Mon 12:30 in plan (commit docs:). Implementer tests pin 12:30 for +240 — correct.
- Ruling: "met" = responded AND solved within window; responded-but-open stays ok/due_soon — matches common SLA semantics — cost: low.
- T10 review: Needs fixes (null description 500). Fix round 1 sent. Ruling: ticket description required (422).
- Ruling: second frontend worktree ~/helpdesk-fe2 (branch revamp-fe2 from 987d139) for Task 17 in parallel with Task 15; expect small merge conflicts in router.tsx/types.ts/test handlers — resolve at merge.
- Ruling: backend-gaps mini task (after Task 12 merge): agents may GET a user directory (staff + customers, limited fields, q search, paginated) for requester/assignee pickers; staff ticket list JSON includes first_responded_at. Frontend then switches pickers to it.
- Task 20 review: Needs fixes (Important: org zone). Ruling: backend normalizes org time_zone to IANA on save (added to 12c hardening round); frontend fix round 1 sent with minors.
- Task 22 review: Needs fixes (Important: sandbox attachment storage budget + message rate limit; demo template timestamp clustering → hero screenshot). Fix round 1 sent with minors. Ruling: trailers per agent model (no change).
- Ruling: ALLOW_SIGNUPS env flag (false on Render) instead of per-org budgets for real orgs — simplest way to protect Neon's 0.5 GB on the public demo — cost if wrong: visitors can't try creating their own workspace on the live demo (demo sandboxes cover it).

## Deferred minor issues

- Task 3: minor (deferred): Brakeman won't flag permits via BaseController#permitted helper — reviewers check by hand.
- Task 4: minor (deferred): public_messages_count drifts if internal flag toggled post-save; customer internal:true silently public (201); bulk rescues only RecordInvalid (non-validation hook error → 500 after partial commits); update? checked before row lock.
- Task 5: minor (deferred): saved_view filters accept lists/null for single-value keys; no length caps on canned body/icon/filter values (public demo abuse); no spec for lead 403 on others' personal records; others' personal record → 403 not 404.
- Task 6: minor (deferred): breach event committed before instrument — Task 9 subscriber must only perform_later; untested RecordNotUnique path + customer PATCH /organization.
- Task 7: minor (deferred): subject/description edits write no TicketEvent → no ticket_updated trigger.
- Task 7: minor (deferred): active:null → 500 (NotNullViolation); concurrent position dupes (cosmetic). Note Task 22: rswag docs exist only for tickets — extend if cheap.
- Task 8: minor (deferred): reject oversized/too-many files in controller before building blobs (DoS headroom); CSP sandbox on attachment responses; spec top-level constants.
- Task 9: minor (deferred): ticket_activity event range may include other txn's events (staff-only, dup broadcast); NotifyJob retry duplicates notifications/emails; mention handle collisions; presence not rate-limited; sla_breached doesn't push live updates; APP_HOST fallback example.com (Task 22: require APP_HOST in render.yaml).
- Task 10: minor (deferred): vote rate limit untested; template 404 untested on customer /tickets; category cross-org update/delete untested; KB lists unpaginated; kb_categories index open to agents (accepted — agents need it for drafts).
- Task 11: minor (deferred): ticket_number/id params leniently cast ("12abc"→12); malformed-param test asserts only 200; audit listing sort unindexed org-wide.
- Task 13: minor (deferred): AI failures/stop_reason unlogged; suggest_reply note protection prompt-only (UI drafts only); 30s timeout + retry can hold Puma ~60s (max_retries 0); truncation not signalled.
- Task 15: minor (deferred): matchesFilters/k/pagination untested; agent assignee filter select mismatch; useUsers gated on bulk_assign_any — update after backend-gaps task.
- Task 12: minor (deferred): no-template-id spec checks hand-picked columns; completeness spec misses child tables w/o organization_id; template_builder.rb 784 lines; attach_files after txn; Render remote_ip behind proxy (Task 22).
- Task 17: minor (deferred): MyTickets key={q} remount drops focus on submit; reply no longer resyncs status when cached status stale.
- Task 15: minor (deferred): single-key shortcuts inert while bulk menu trigger focused; no Forward test.
- Task 12: minor (deferred): cap overshoot under concurrency; rare 500 when reusable idle sandbox purged mid-request; partly-breached tickets skip realign; make_room purge errors unrescued; invited sandbox users need suffixed email shown in UI (Task 19).
- Task 18: minor (deferred): unsaved guard bypassed by sign-out/persona switch; slug placeholder on existing articles; unpublish saves pending edits silently; duplicated select class; main chunk >500kB (Task 22).
- Task 16: minor (deferred): full-size image thumbnails; untested presence reply/typing expiry/Sheet; duplicate files.ts helper vs portal (unify at merge); ai_generated stored only after t13 merge.
- Task 12b: minor (deferred): handle rule duplicated Ruby/SQL; q matches sandbox suffix.
- Task 16: minor (deferred): queue files still use can('bulk_assign_any') as role proxy; useStaff/useRequesters hide loading/error.
- Task 12c: minor (deferred): admins of real orgs can read members' reset links (by design, document in README); SPA token pages should strip token via history.replaceState + Referrer-Policy no-referrer (Task 19 fix / Task 22).
- Task 20: minor (deferred): duplicate "Retry" button names; status para mounted with text; category key collision with "Uncategorized".
- Task 19: minor (deferred): base rel=noopener inert; dev mail host localhost:3000 vs Vite port → Task 22 (dev APP_HOST should point at SPA origin).
- Final: minor (deferred): one IP can exhaust the shared 100 MB sandbox upload budget until purge; budget check not locked (small overshoot).
