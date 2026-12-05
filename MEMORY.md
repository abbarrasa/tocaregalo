# TocaRegalo project memory

Last updated: 2026-12-04. Dated handoff — verify current `git status` and files before editing. Supersedes earlier historical assumptions where newer migrations/features exist.

## Product & architectural baseline

- **Repository:** TypeScript + Vue 3 + Bootstrap 5 + Cloudflare Workers/D1 + Resend; Symfony is a separate repository. Preserve security and product invariants in AGENTS.md.
- **Routing and public pages:** Worker serves `/api`, `/api/*`, `/health`; Vue app at `/app/`; public SEO pages, robots/sitemap and legal pages remain separate. Preserve same-origin routing and real 404s.
- **Architecture migration:** Backend refactor is in progress on `feature/clean-architecture-backend`. Task 1 relocated adapters under `src/adapters/`; contract extraction covers auth, sessions, current-account reads, profiles, counters, verification, recovery, mail, OAuth state/security/provider, social identity, groups, invitations, members, events, notifications, and recipient reads under `src/application/ports/`. OAuth initiation and callback orchestration run through `StartSocialAuthService` and `CompleteSocialAuthService`; HTTP presents transport responses. D1 group and event operations are separated into `GroupsRepository` and `EventsRepository`. Shared account/session/protected-assignment models and neutral errors are in `models/`. Secure draw randomness, UUID generation for account/group/event/draw IDs and notification leases, system time for account/event creation, session issuance/authentication and social identity linking, profile updates, invitation issuance/acceptance/management, member removal, scheduled processing, event lifecycle, email verification, draw notification and password recovery processing, and rate limiting, AES-GCM/HMAC protection, token operations, and auth-rate key hashing live behind application ports. D1 draw persistence receives protected envelopes. Transitional re-exports preserve service import paths. Composition remains in `src/worker.ts`. Target and sequence: `docs/architecture/clean-architecture-refactoring.md`.
- **Frontend phase:** Vue components and clients remain in `frontend/src/`; extracting framework-independent controllers is phase two.
- **Migrations (`0001`–`0014`):** Preserve schema and trigger history. `0010` lifecycle/version fences; `0011` bounded scheduled jobs and retry fences; `0012` durable closure notifications; `0013` social identities/OAuth states; `0014` recovery for accounts without credentials.

## Test & environment notes

- **Runtime:** Node >=24; native TypeScript and `node:sqlite`; integration tests use ephemeral Miniflare/workerd D1. Trigger migrations use `tests/helpers/migrations.ts` and explicit `-- statement-breakpoint` delimiters.
- **Pinned tools:** `@noble/hashes` 2.4.0; Miniflare 5.20261118.0-beta; TS 7 backend and TS 6 frontend via `frontend/typecheck.cjs`.
- **Validation:** `npm test` includes backend, architecture and frontend tests; run `npm run typecheck`, `npm run build:site` for Worker/build changes, and Sites build/validation when its graph changes.
- **Security contracts:** Profile edits are session/CSRF scoped; password updates revoke every session; field errors use `{ code, fields }`; national phone prefix defaults to `+34`. Resend test mode/rerouting requires `APP_ENV=development`.
- **Email:** `MailDelivery` is provider-neutral; templates escape HTML and provide text alternatives. Resend configuration and routing stay in its adapter. Local test calls are intercepted; no real delivery has been certified.
- **Secrets and production:** No remote deployment/migrations, production secrets, real delivery testing, or production Argon2/Cron capacity certification. Do not infer the 60-second closure objective from the Cron cadence.

## Current task handoff

- Core dependency isolation is enforced by `tsconfig.core.json`; architecture tests validate all source-layer import directions (including type-only imports) and reject cross-layer cycles. HTTP handlers use incoming application ports for authentication, profile, rate limiting, sessions, account reads, verification, recovery, groups, events, invitations, members, private recipient reads and event lifecycle; concrete use cases remain composed in bootstrap. `RecipientResult` is an application model. `npm run typecheck` checks the core before Node, Worker and frontend. Session token cryptography uses `SessionTokenSecurity` / `WebCryptoSessionTokenSecurity`; domain modules retain pure token validation and policy. Latest HTTP composition is in `src/bootstrap/http-application.ts`. Never deploy or run persistent/remote migrations for this refactor.
