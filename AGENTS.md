# Instructions for AI agents

Applies to the TocaRegalo repository. Read [MEMORY.md](./MEMORY.md) and [README.md](./README.md) for current invariants and commands, and verify the working tree before editing. Current user instructions take precedence.

## Fast feature workflow

1. **Inspect first (read-only):** Check `git status --short --branch`, relevant code, and existing tests before proposing changes.
2. **Short plan first:** Present a concise plan (target files, behavior/edge cases, and tests to add/update) and wait for explicit approval before modifying code or migrations. Do not ask again for routine sub-steps once approved.
3. **Protect existing behavior & tests:** Keep existing public contracts, auth/CSRF rules, D1 schemas/triggers, and passing tests intact unless explicitly asked to change them.
4. **Tests & lightweight memory:** Add or update focused tests for new behavior, failure modes, and regressions. Run `npm test`, `npm run typecheck`, and `git diff --check` (plus `npm run build:site` when touching frontend, Worker routing, or build config). When changing frontend assets/imports included in the ChatGPT Sites bundle, its Worker import graph, or the Sites packager, also run `npm run build:chatgpt-sites` and `npm run validate:chatgpt-sites`. Update only the relevant section of `MEMORY.md` when a feature adds durable contracts, migrations, or gotchas—skip changelog-style bloat.

## Git rules

- Check `git status --short --branch` and local branches before switching; preserve pre-existing changes.
- Branch from current local `dev` as `feature/<short-kebab-case-name>` when requested; never silently update `dev` from remote.
- Never run `reset`, `restore`, `clean`, `stash`, `commit`, `amend`, `rebase`, `merge`, `force-push`, or `push` unless explicitly requested, and do not stage files unless asked.

## Stack & layer boundaries

- **Stack:** TypeScript + Vue 3 + Bootstrap 5 in `frontend/` (TS 6 via `frontend/typecheck.cjs`); TypeScript 7 Worker API in `src/`, Cloudflare D1 migrations in `migrations/`, and Resend HTTPS implemented in `src/adapters/infrastructure/mail/`. Install through the root lockfile with `npm ci`; retain Node >=24 and explicit `.ts` imports with erasable TypeScript.
- **Scope:** This Clean Architecture refactoring covers the backend. Keep the existing Vue frontend structure and behavior outside its scope. Preserve current public contracts, behavior, security, transaction guarantees, algorithms, batch sizes, retries and capacity limits. Do not introduce scaling or product changes as part of this refactor.
- **Domain (`src/domain/`):** Keep business values, rules, policies and algorithms pure. Do not import application, adapters, framework/provider packages or platform types. Do not perform I/O, read environment configuration, use Web Crypto or read the global clock. Receive nondeterministic inputs explicitly.
- **Application (`src/application/`):** Implement use cases and declare incoming ports in `ports/incoming/` and outgoing ports in `ports/outgoing/`. Use application ports when one use case collaborates with another; do not import concrete service classes for that collaboration. Keep shared application models in `models/` and expected failures as typed, technology-neutral errors in `errors/`; do not throw generic `Error` for an expected use-case outcome. Depend only on domain and application modules, including for type-only imports. Do not depend on HTTP, SQL, D1, Cloudflare, Vue, provider SDKs or concrete adapters. Validate use-case inputs with domain rules regardless of the calling adapter.
- **HTTP (`src/adapters/http/`):** Interpret requests and present responses, cookies, redirects and safe field errors. Apply endpoint-specific transport security and invoke incoming application contracts. Do not import repositories, provider clients, concrete mail transports or key-loading implementations. Preserve each endpoint's existing authentication, Origin and CSRF requirements.
- **Persistence (`src/adapters/persistence/d1/`):** Implement outgoing application ports with D1 SQL and map persisted representations to neutral models. Keep `d1.ts` internal to this adapter. Enforce authorization, credential currency, optimistic concurrency and atomic side effects in the transaction that commits the operation. Do not import one repository from another or perform encryption or provider calls in repositories. Preserve existing schemas, triggers, rollback and historical-data behavior.
- **Infrastructure (`src/adapters/infrastructure/`):** Implement cryptography and password hashing in `crypto/`, email templates/senders and Resend in `mail/`, Google in `social-auth/`, and clock/ID services in `runtime/`. Use the injected `Clock` for time-dependent adapter behavior; `SystemClock` is the only implementation that reads `Date.now()`. Implement application ports without exposing provider details or `CryptoKey` to the core. Compose dependencies through injected ports rather than importing another adapter's implementation.
- **Composition (`src/bootstrap/`):** Parse platform configuration and connect concrete adapters to use cases. Keep `src/worker.ts` as the Worker entry point for `fetch`, `scheduled` and execution context integration. Preserve deferred loading of secrets so unrelated operations remain available.
- **Frontend (`frontend/`):** Share one `HttpClient` per app instance with in-memory CSRF; keep domain clients separate (`api.ts`, `group-client.ts`, `invitation-client.ts`, `event-client.ts`, `event-lifecycle-client.ts`, `recipient-client.ts`). Fence stale async responses on navigation, resource switch, or unmount; clear private state on `401` and handle `404`/`409`/`503` without auto-retrying ambiguous mutations. Never infer permissions from visible controls or effective closure from scheduled dates.
- **Migration status:** The backend architecture refactoring is implemented; see `docs/architecture/clean-architecture-refactoring.md` for scope and status. Keep the boundaries below enforced and update the report if a regression or remaining deviation is found. Migration `0015_social_provider_neutral.sql` removes Google-only D1 checks from social identity and OAuth state storage while preserving existing records and constraints; the configured provider ID is the namespace supplied through the application port.
- **Architecture checks:** Enforce dependency direction for runtime and type-only imports, reject cross-layer cycles, and typecheck domain/application without Node, DOM or Cloudflare globals. Include architecture and contract tests in the test commands actually run by CI. Keyset pagination must not use OFFSET; a bounded existence check for a minimum member count is not pagination.
- **Code & test style:** Avoid `any`, unsafe casts, broad exception swallowing and speculative abstractions. Keep focused behavioral, security, concurrency and rollback tests; do not remove passing tests to simplify the refactor.

## Core domain & security invariants

- **Session & CSRF:** Derive acting account ID strictly from a verified session (`__Host-tocaregalo_session`: `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, no `Domain`). Require exact HTTPS `APP_ORIGIN` (no trailing slash/path) and session-bound `X-CSRF-Token` on state-changing requests. Never store tokens, passwords, codes, sessions, or assignments in `localStorage`/`sessionStorage`, URLs, or logs; never log secrets or PII.
- **Auth & accounts:** Public registration requires `email`, `password`, and `name` (`lastName` and `phone` optional). The **only** password rule is at least 6 Unicode code points (no max length, composition rules, trimming, or normalization). Login accepts normalized email or international phone (`+` + up to 15 digits) + password, checking credential currency so concurrent resets invalidate old sessions. Unverified accounts can log in; email verification and password recovery use separate domain-separated SHA-256 token hashes and atomic D1 batches.
- **Phone login:** Login accepts international phones with `+` and national phones using `LOCAL_COUNTRY_PHONE_PREFIX` (default `+34`); stored phones remain canonical international numbers.
- **Profile updates:** `PATCH /api/me/profile` derives account identity only from the verified session and requires session CSRF/origin checks. Profile edits are atomic; email changes clear verification and invalidate email/recovery challenges, while password changes require the current password and revoke every session.
- **Field errors:** Public registration and profile validation return safe `{ code, fields }` payloads; `fields` maps frontend control names to user-safe Spanish messages, and UI components may mark/focus only those fields.
- **Resend development:** Test mode/redirection require `APP_ENV=development`; test mode skips external calls and redirection replaces only `to`, with no PII/provider details in logs.
- **Social auth:** Social identities use `(provider, subject)` and may link to an existing account only after provider email verification. The configured social-provider adapter supplies a provider-neutral ID that namespaces OAuth state and identities; current public routes and infrastructure still expose Google only. Application outcomes classify provider failures only as `invalid` or `unavailable`; provider-specific stages remain inside adapters. OAuth state is consumed once and stored hashed; provider subjects and verified email identities, never browser-supplied account IDs, decide account resolution. Issue sessions only through `SessionService`.
- **Groups, invitations & members:** Enforce ownership in SQL for owner-only mutations (group creation, owner invitations, member removal, event creation, draw/close). Use keyset pagination (default 20, max 50, lookahead +1) without `OFFSET` or snapshot guarantees; cursors never authorize access. Removing a member cancels active unconsumed invitations for their stored email and removes membership in one D1 batch while preserving encrypted draw snapshots.
- **Events, draws, private recipient & cron:** Events keep `id`, `groupId`, `closureAtMs` (`null` or future safe integer ms > server `createdAtMs`), and immutable `createdAtMs` (`0008_event_creation_order.sql` trigger). Draws include all current members (minimum 3), use uniform rejection-sampled Fisher-Yates without fixed points, encrypt envelopes with AES-GCM (bound to key ID/draw/giver) + draw-scoped HMAC index, and read keys from Worker secrets (`DRAW_KEY_ID`, `DRAW_CIPHER_KEY_HEX`, `DRAW_INDEX_KEY_HEX`, optional `DRAW_PREVIOUS_CIPHER_KEYS_JSON`). `GET /api/events/:id/recipient` returns only the caller's own current-draw assignment after a post-decryption permission/version recheck. Cron (`* * * * *`) processes bounded due closes (20), redraws (20), and up to 20 combined leased emails for new draws, unavailable draws, and removed group members with fenced retries and aggregate-only logs.
- **Frontend (`frontend/`):** Share one `HttpClient` per app instance with in-memory CSRF; keep domain clients separate (`api.ts`, `group-client.ts`, `invitation-client.ts`, `event-client.ts`, `event-lifecycle-client.ts`, `recipient-client.ts`). Fence stale async responses on navigation, resource switch, or unmount; clear private state on `401` and handle `404`/`409`/`503` without auto-retrying ambiguous mutations. Never infer permissions from visible controls or effective closure from scheduled dates.

## Commands & local boundaries

```sh
npm ci
npm test
npm run test:unit
npm run test:integration
npm run typecheck
npm run build:site
npm run build:chatgpt-sites
npm run validate:chatgpt-sites
git diff --check
```

- Run the ChatGPT Sites build and validator when a change affects its frontend assets or imports, Worker bundle graph, or packager. CI also runs both commands on pull requests and pushes to `dev` and `main`.
- Use `npm run dev:api` + `npm run dev:frontend` (`https://localhost:5173/`) for local browser work; run `npm run db:migrate:local` deliberately on persistent local D1 (integration tests use ephemeral D1).
- Do not deploy, run remote migrations, touch remote resources, or send real emails unless explicitly requested and configured. Local/workerd/jsdom passes do not certify remote D1, production CPU/Cron timing, or real email delivery.
