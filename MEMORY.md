# TocaRegalo project memory

Last updated: 2026-12-15. Dated handoff — verify current `git status` and files before editing. Supersedes earlier historical assumptions where newer migrations/features exist.

## Product & architectural baseline

- **Repository:** TypeScript + Vue 3 + Bootstrap 5 + Cloudflare Workers/D1 + Resend; Symfony is a separate repository. Preserve security and product invariants in AGENTS.md.
- **Routing and public pages:** Worker serves `/api`, `/api/*`, `/health`; Vue app at `/app/`; public SEO pages, robots/sitemap and legal pages remain separate. Preserve same-origin routing and real 404s.
- **Architecture:** Backend Clean Architecture refactoring is implemented. Adapters are under `src/adapters/`, composition is in `src/bootstrap/`, and `src/worker.ts` is the Worker entry point. Use cases declare incoming/outgoing ports for auth, sessions, profiles, OAuth, social identity, groups, invitations, members, events, draws, notifications, recovery and verification. Domain/application purity, dependency direction, and cross-layer cycles are checked by `tsconfig.core.json` and architecture tests. D1 draw persistence receives protected envelopes. Scope and evidence: `docs/architecture/clean-architecture-refactoring.md`.
- **Migrations (`0001`–`0017`):** Preserve migration history. `0010` lifecycle/version fences; `0011` bounded scheduled jobs and retry fences; `0012` durable notification queue; `0013` social identities/OAuth states; `0014` recovery for accounts without credentials; `0015` provider-neutral social identity/OAuth state IDs while preserving Google rows; `0016` queues a participant notice whenever the current draw changes; `0017` separates draw-ready, draw-unavailable and member-removal notices. Membership invalidation/closure/removal notices are transactional; removed members get only the removal notice while remaining draw participants receive invalidation notices. No historical notices are backfilled.

## Test & environment notes

- **Runtime:** Node >=24; native TypeScript and `node:sqlite`; integration tests use ephemeral Miniflare/workerd D1. Trigger migrations use `tests/helpers/migrations.ts` and explicit `-- statement-breakpoint` delimiters.
- **Pinned tools:** `@noble/hashes` 2.4.0; Miniflare 5.20261118.0-beta; TS 7 backend and TS 6 frontend via `frontend/typecheck.cjs`.
- **Validation:** Latest backend close-out: `npm test` passed (294 backend/architecture and 119 frontend tests), `npm run typecheck` passed, `npm run build:site` completed its dry run, and the Sites artifact built and passed its validator in an isolated output directory. Direct validation in the workspace sees an extra `dist/worker-production` directory; preserve and inspect workspace artifacts before rerunning there. CI runs Sites build and validation.
- **Security contracts:** Profile edits are session/CSRF scoped; password updates revoke every session; field errors use `{ code, fields }`; national phone prefix defaults to `+34`. Resend test mode/rerouting requires `APP_ENV=development`.
- **Email:** `MailDelivery` is provider-neutral; templates escape HTML and provide text alternatives. Resend configuration and routing stay in its adapter. Local test calls are intercepted; no real delivery has been certified.
- Draw notification emails use `APP_PUBLIC_URL` (for example `https://localhost:5173/app/` locally and `https://tocaregalo.es/app/` in production) plus the private hash route `#events/<event-id>`. Separate durable notices cover new assignments, invalidated/closed draws and removed group members; emails never include assignment details. The scheduled processor handles at most 20 combined email notices per run, and assignment access still requires the authenticated application.
- **Secrets and production:** No remote deployment/migrations, production secrets, real delivery testing, or production Argon2/Cron capacity certification. Do not infer the 60-second closure objective from the Cron cadence.

## Current task handoff

- Core dependency isolation is enforced by `tsconfig.core.json`; architecture tests validate all source-layer import directions (including type-only imports) and reject cross-layer cycles. HTTP handlers use incoming application ports; collaborating use cases use outgoing application contracts. `npm run typecheck` checks the core before Node, Worker and frontend. Session token cryptography uses `SessionTokenSecurity` / `WebCryptoSessionTokenSecurity`; domain modules retain pure token validation and policy. Latest HTTP composition is in `src/bootstrap/http-application.ts`. Never deploy or run persistent/remote migrations for this refactor.
- Social provider IDs now come from the configured application port; provider identity claims contain no storage namespace. Current Google URL routes and Google implementation are unchanged. Migration 0015 removes Google-only storage checks, retains non-empty provider checks, existing rows, uniqueness, indexes, and account cascade.
- Time-dependent HTTP guards and Google token-expiry checks use the injected `Clock`; keep `SystemClock` as the sole `Date.now()` adapter and test expiry boundaries with fake clocks.
- OAuth application errors expose only provider-neutral `invalid`/`unavailable` outcomes; keep Google exchange/JWKS/configuration stages inside infrastructure.
