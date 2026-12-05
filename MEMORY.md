# TocaRegalo project memory

Last updated: 2026-12-05. Dated handoff — verify current `git status` and files before editing. Supersedes earlier historical assumptions where newer migrations/features exist.

## Product & architectural baseline

- **Repository:** TypeScript + Vue 3 + Bootstrap 5 + Cloudflare Workers/D1 + Resend; Symfony is a separate repository. Preserve security and product invariants in AGENTS.md.
- **Routing and public pages:** Worker serves `/api`, `/api/*`, `/health`; Vue app at `/app/`; public SEO pages, robots/sitemap and legal pages remain separate. Preserve same-origin routing and real 404s.
- **Architecture:** Backend Clean Architecture phase is implemented in the current working tree on `feature/clean-architecture-backend`; changes remain local and uncommitted. Adapters are under `src/adapters/`, composition is in `src/bootstrap/`, and `src/worker.ts` is the Worker entry point. Use cases declare incoming/outgoing ports for auth, sessions, profiles, OAuth, social identity, groups, invitations, members, events, draws, notifications, recovery and verification. Domain/application purity, dependency direction, and cross-layer cycles are checked by `tsconfig.core.json` and architecture tests. D1 draw persistence receives protected envelopes. Frontend phase two is underway on `feature/clean-architecture-frontend`; pagination and hash navigation controllers plus API models, ports, neutral errors, HTTP/browser adapters, and bootstrap composition are in their target layers. Scope/status: `docs/architecture/clean-architecture-refactoring.md`.
- **Frontend phase:** Phase two has begun on `feature/clean-architecture-frontend`. Shared pagination and hash-navigation coordination are in application controllers; API contracts/errors are in application, concrete clients/transport in adapters, and one shared CSRF-aware client set is composed in `frontend/src/bootstrap/clients.ts`. Vue receives only application ports. OAuth redirect is injected through a browser port.
- **Migrations (`0001`–`0015`):** Preserve migration history. `0010` lifecycle/version fences; `0011` bounded scheduled jobs and retry fences; `0012` durable closure notifications; `0013` social identities/OAuth states; `0014` recovery for accounts without credentials; `0015` provider-neutral social identity/OAuth state IDs while preserving Google rows.

## Test & environment notes

- **Runtime:** Node >=24; native TypeScript and `node:sqlite`; integration tests use ephemeral Miniflare/workerd D1. Trigger migrations use `tests/helpers/migrations.ts` and explicit `-- statement-breakpoint` delimiters.
- **Pinned tools:** `@noble/hashes` 2.4.0; Miniflare 5.20261118.0-beta; TS 7 backend and TS 6 frontend via `frontend/typecheck.cjs`.
- **Validation:** After the client-boundary slice, `npm test` passed (301 backend/architecture and 129 frontend tests), `npm run typecheck` passed, and `npm run build:site` completed its dry run. Wrangler reports a read-only user-level log directory but exits successfully. CI runs Sites build and validation.
- **Security contracts:** Profile edits are session/CSRF scoped; password updates revoke every session; field errors use `{ code, fields }`; national phone prefix defaults to `+34`. Resend test mode/rerouting requires `APP_ENV=development`.
- **Email:** `MailDelivery` is provider-neutral; templates escape HTML and provide text alternatives. Resend configuration and routing stay in its adapter. Local test calls are intercepted; no real delivery has been certified.
- **Secrets and production:** No remote deployment/migrations, production secrets, real delivery testing, or production Argon2/Cron capacity certification. Do not infer the 60-second closure objective from the Cron cadence.

## Current task handoff

- Core dependency isolation is enforced by `tsconfig.core.json`; architecture tests validate all source-layer import directions (including type-only imports) and reject cross-layer cycles. HTTP handlers use incoming application ports; collaborating use cases use outgoing application contracts. `npm run typecheck` checks the core before Node, Worker and frontend. Session token cryptography uses `SessionTokenSecurity` / `WebCryptoSessionTokenSecurity`; domain modules retain pure token validation and policy. Latest HTTP composition is in `src/bootstrap/http-application.ts`. Never deploy or run persistent/remote migrations for this refactor.
- Social provider IDs now come from the configured application port; provider identity claims contain no storage namespace. Current Google URL routes and Google implementation are unchanged. Migration 0015 removes Google-only storage checks, retains non-empty provider checks, existing rows, uniqueness, indexes, and account cascade.
- Time-dependent HTTP guards and Google token-expiry checks use the injected `Clock`; keep `SystemClock` as the sole `Date.now()` adapter and test expiry boundaries with fake clocks.
- OAuth application errors expose only provider-neutral `invalid`/`unavailable` outcomes; keep Google exchange/JWKS/configuration stages inside infrastructure.
