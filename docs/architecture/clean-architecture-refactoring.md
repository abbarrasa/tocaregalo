# Clean Architecture Refactoring Report for TocaRegalo

## Objective and approved decisions

TocaRegalo partially implements Clean Architecture. Its services already use numerous persistence and email ports, but the domain contains cryptographic mechanisms, HTTP directly orchestrates part of the OAuth flow, and some policies reside in repositories. The refactoring must correct these dependencies while preserving existing behavior.

The approved architectural decisions are:

1. Move HTTP, persistence, and infrastructure into a new `src/adapters/` hierarchy. Keep domain and application in `src/domain/` and `src/application/`, and place the composition root in `src/bootstrap/`.
2. Deliver the work in two phases: the backend first, followed by extraction of frontend orchestration independent of Vue. The first phase preserves the frontend's organization and behavior.
3. Preserve existing behavior and limits. Do not introduce new product limits, queues, services, algorithm changes, or capacity increases during this refactoring.

This report prepares the implementation. Target paths describe the future structure: source files have not yet been moved, and the target instructions have not been applied to the current `AGENTS.md`. Approval of these decisions does not, by itself, authorize code changes or migrations.

## Findings and validation baseline

The initial audit covers commit `aeba3d3` on `dev`, with a clean working tree. Validation completed successfully: `npm test` with 186 backend tests and 119 frontend tests passing, `npm run test:unit`, `npm run typecheck`, and `git diff --check`. Miniflare required permission to open local sockets; the subsequent full test run passed. These results establish the audit baseline; they do not certify future changes or the production environment.

| Area | Current state | Required change |
| --- | --- | --- |
| Application dependencies | Many services receive `Store` contracts, senders, and `PasswordHasher` | Extract stable contracts and define use-case inputs |
| Domain | Contains Web Crypto, keys, tokens, and transport formats | Separate pure policies from mechanisms and representation |
| OAuth | HTTP depends on Google and the state repository | Orchestrate initiation and callback in application through ports |
| Models and errors | HTTP imports persistence types and infrastructure errors | Define technology-neutral contracts in application |
| Social account linking | The repository decides account adoption, rejection, and creation | Express policies in the core while preserving SQL revalidation |
| Persistence | Strong SQL, batch, and trigger guarantees | Make those guarantees explicit obligations of the ports |
| Legacy draw repository | Mixes validation, encryption, and storage | Separate responsibilities while preserving fixtures and historical compatibility |
| Email | `MailDelivery` already decouples Resend | Preserve the contract and reorganize implementations |
| Frontend | Separate transport; orchestration in Vue components and composables | Extract controllers in the second phase |
| Architecture enforcement | Type checking does not enforce dependency boundaries | Add isolated core compilation and architecture checks |

Existing services already implement use cases. A class per action, a dependency injection container, an ORM, and generic repositories are not required. Declaring an interface in a service file is not inherently a violation: extracting it improves organization, whereas removing external dependencies addresses coupling.

## Dependency rules

| Layer | Responsibilities | Allowed dependencies |
| --- | --- | --- |
| `domain/` | Pure values, rules, states, and algorithms | Domain and standard operations without external side effects |
| `application/` | Use cases, ports, orchestration, and outcomes | Domain and application |
| `adapters/http/` | Bodies, parameters, cookies, Origin, headers, responses, and redirects | Incoming application contracts and models; pure domain validators where appropriate |
| `adapters/persistence/d1/` | SQL, mappings, batches, constraints, and concurrency | Outgoing ports, application models, and domain |
| `adapters/infrastructure/` | Cryptography, providers, clocks, and identifiers | Application ports and models; required domain types |
| `bootstrap/` | Configuration and dependency graph construction | All layers |
| `worker.ts` | Platform entry point for `fetch`, `scheduled`, and Worker context | Composition root and platform types |

These rules also apply to type-only imports. Domain and application must not import adapters, Cloudflare, Vue, or providers. HTTP must not import repositories or concrete Google, Resend, or key-management implementations. A repository must not import another repository. Adapters collaborate through ports injected by the composition root.

Core purity does not require removing SQL authorization or version checks. The core expresses the rule, and the adapter ensures that the write still satisfies it at commit time, including under concurrent operations.

## Target backend structure

```text
src/
├── domain/
│   ├── authentication.ts
│   ├── draw.ts
│   ├── event-lifecycle.ts
│   ├── events.ts
│   ├── groups.ts
│   ├── invitations.ts
│   ├── members.ts
│   ├── social-auth.ts
│   ├── validation.ts
│   └── ... remaining pure models and policies
├── application/
│   ├── ports/
│   │   ├── incoming/
│   │   │   ├── authentication.ts
│   │   │   ├── sessions.ts
│   │   │   ├── profile.ts
│   │   │   ├── social-auth.ts
│   │   │   ├── groups.ts
│   │   │   ├── invitations.ts
│   │   │   ├── members.ts
│   │   │   ├── events.ts
│   │   │   └── scheduled-processing.ts
│   │   └── outgoing/
│   │       ├── account-store.ts
│   │       ├── credential-store.ts
│   │       ├── session-store.ts
│   │       ├── profile-store.ts
│   │       ├── auth-counter-store.ts
│   │       ├── auth-rate-key-hasher.ts
│   │       ├── verification-store.ts
│   │       ├── recovery-store.ts
│   │       ├── social-identity-store.ts
│   │       ├── oauth-state-store.ts
│   │       ├── social-provider.ts
│   │       ├── group-store.ts
│   │       ├── invitation-store.ts
│   │       ├── member-store.ts
│   │       ├── event-store.ts
│   │       ├── event-lifecycle-store.ts
│   │       ├── recipient-store.ts
│   │       ├── event-processing-store.ts
│   │       ├── draw-notification-store.ts
│   │       ├── mail-delivery.ts
│   │       ├── message-senders.ts
│   │       ├── password-hasher.ts
│   │       ├── recipient-protection.ts
│   │       ├── invitation-token-security.ts
│   │       ├── id-generator.ts
│   │       ├── clock.ts
│   │       ├── token-security.ts
│   │       └── ... remaining outgoing ports
│   ├── models/
│   │   ├── account.ts
│   │   ├── session.ts
│   │   ├── pagination.ts
│   │   └── protected-assignment.ts
│   ├── errors/
│   │   ├── account-errors.ts
│   │   ├── security-errors.ts
│   │   └── delivery-errors.ts
│   ├── start-social-auth-service.ts
│   ├── complete-social-auth-service.ts
│   └── ... existing services in their application location
├── adapters/
│   ├── http/
│   │   ├── validation/
│   │   ├── presenters/
│   │   ├── security/
│   │   ├── router.ts
│   │   └── ... existing handlers
│   ├── persistence/
│   │   └── d1/
│   │       ├── d1.ts
│   │       ├── events-repository.ts
│   │       └── ... existing repositories
│   └── infrastructure/
│       ├── crypto/
│       │   ├── argon2-password-hasher.ts
│       │   ├── web-crypto-recipient-protection.ts
│       │   ├── web-crypto-token-security.ts
│       │   ├── secure-random-index.ts
│       │   └── recipient-key.ts
│       ├── mail/
│       │   ├── resend-transport.ts
│       │   ├── email-templates.ts
│       │   └── ... existing senders
│       ├── social-auth/
│       │   └── google-social-auth.ts
│       └── runtime/
│           ├── system-clock.ts
│           └── uuid-generator.ts
├── bootstrap/
│   ├── configuration.ts
│   ├── create-http-application.ts
│   └── create-scheduled-application.ts
└── worker.ts

migrations/                       # Preserve location and history
tests/
├── architecture/
├── contracts/
└── ... existing tests
```

Port files may group related interfaces. Services retain their names and are not moved for purely cosmetic reasons. Create supporting HTTP subdirectories when extracting concrete responsibilities, without adding empty modules.

## Adapter relocation map

In the following tables, source prefixes identify existing code and target prefixes identify the future architecture. They must not be confused with allowed dependencies during implementation.

### HTTP

The HTTP adapter relocation is complete. These files moved from `src/http/` to `src/adapters/http/` with their names preserved:

```text
application-origin.ts          auth-body.ts
auth-routes.ts                 email-verification-routes.ts
event-lifecycle-routes.ts      event-routes.ts
group-routes.ts                invitation-routes.ts
member-routes.ts               password-recovery-routes.ts
profile-routes.ts              recipient-routes.ts
session-cookie.ts              session-routes.ts
social-auth-routes.ts
```

JSON body reading and transport-level validation live in `src/adapters/http/validation/auth-body.ts`, including `readAuthObject` to preserve transport errors separately from JSON-shape errors; registration/login and profile parsing delegate from `authentication.ts` and `profile.ts` to domain validation; the shared JSON-object guard lives in `json-object.ts`; event creation body, list query, and versioned-cursor parsing live in `events.ts`; group name and pagination parsing live in `groups.ts`; member and invitation body/pagination/acceptance-token parsing live in `members.ts` and `invitations.ts`; email verification, password recovery, and OAuth callback query parsers live in their respective validation modules, alongside recovery identifier parsing; pagination query cardinality checks live in `query-parameters.ts`. URL path-segment decoding is shared through `path-segment.ts`, while each route preserves its own malformed/empty identifier response mapping. `router.ts` now resolves request paths to the existing endpoint categories, preserving precedence and the session fallback. Scheduled event and notification dependency composition lives in `src/bootstrap/create-scheduled-application.ts`; shared mail and recipient-protection adapters are created through `bootstrap/configuration.ts`. Registration/login dependencies are composed in `src/bootstrap/authentication-http.ts`; current-account and session-route dependencies are composed in `src/bootstrap/session-http.ts`; Google OAuth dependencies are composed in `src/bootstrap/social-auth-http.ts`; recipient-read dependencies are composed in `src/bootstrap/recipient-http.ts` with key loading still deferred; password recovery is composed in `src/bootstrap/password-recovery-http.ts` and receives Worker `waitUntil` as a callback; email verification is composed in `src/bootstrap/email-verification-http.ts`. `worker.ts` remains the Cloudflare entry point and retains the shared session and global error boundary. HTTPS application-origin validation, exact request Origin checks, and session-bound CSRF checks are shared under `src/adapters/http/security/`. JSON private responses share presenters in `src/adapters/http/presenters/json-response.ts`, including OAuth's strict `no-store` precedence. Other route-specific input parsing into `src/adapters/http/validation/` and remaining error presentation and transport-security helpers remain for later backend tasks.

### D1 persistence

The D1 adapter relocation is complete. These files moved from `src/persistence/` to `src/adapters/persistence/d1/` with their names preserved:

```text
accounts-repository.ts             auth-counters-repository.ts
credentials-repository.ts          d1.ts
draw-notifications-repository.ts   draw-repository.ts
email-verifications-repository.ts  event-lifecycle-repository.ts
event-processing-repository.ts    events-repository.ts
groups-repository.ts
invitations-repository.ts         members-repository.ts
oauth-states-repository.ts        password-recoveries-repository.ts
recipients-repository.ts          sessions-repository.ts
social-accounts-repository.ts
```

Event operations are implemented by `events-repository.ts`; `groups-repository.ts` implements only `GroupStore`. `d1.ts` is an internal SQL adapter contract, not an application port for database independence. A replacement database must implement functional ports and their transactional guarantees.

### Infrastructure

The existing infrastructure files moved to these destinations:

| Original source | Current destination |
| --- | --- |
| `src/infrastructure/argon2-password-hasher.ts` | `src/adapters/infrastructure/crypto/argon2-password-hasher.ts` |
| `src/infrastructure/recipient-key.ts` | `src/adapters/infrastructure/crypto/recipient-key.ts` |
| `src/infrastructure/google-social-auth.ts` | `src/adapters/infrastructure/social-auth/google-social-auth.ts` |
| `src/infrastructure/resend-transport.ts` | `src/adapters/infrastructure/mail/resend-transport.ts` |
| `src/infrastructure/email-templates.ts` | `src/adapters/infrastructure/mail/email-templates.ts` |
| `src/infrastructure/draw-notification-email-sender.ts` | `src/adapters/infrastructure/mail/draw-notification-email-sender.ts` |
| `src/infrastructure/invitation-email-sender.ts` | `src/adapters/infrastructure/mail/invitation-email-sender.ts` |
| `src/infrastructure/recovery-email-sender.ts` | `src/adapters/infrastructure/mail/recovery-email-sender.ts` |
| `src/infrastructure/verification-email-sender.ts` | `src/adapters/infrastructure/mail/verification-email-sender.ts` |

### Technical code extracted from the domain

| Current source | Responsibility retained in the core | Technical implementation target |
| --- | --- | --- |
| `src/domain/draw.ts` | `drawRecipients`, `shuffled`, and the pure `RandomIndex` contract | `src/adapters/infrastructure/crypto/secure-random-index.ts` |
| `src/domain/recipient-protection.ts` | Technology-neutral contracts in `src/application/models/protected-assignment.ts` and `src/application/ports/outgoing/recipient-protection.ts` | `src/adapters/infrastructure/crypto/web-crypto-recipient-protection.ts` |
| `src/domain/session.ts` | Pure token format validation and CSRF comparison | Generation, hashing, and CSRF derivation in `src/adapters/infrastructure/crypto/web-crypto-session-token-security.ts` |
| `src/domain/email-verification.ts` | Pure format validation and expiration policy | Generation and hashing in `src/adapters/infrastructure/crypto/web-crypto-token-security.ts` |
| `src/domain/password-recovery.ts` | Pure format validation and recovery policy | Generation and hashing in `src/adapters/infrastructure/crypto/web-crypto-token-security.ts` |
| `src/domain/invitations.ts` | Invitation lifetime, states, input rules, and token format validation | Generation and hashing through `InvitationTokenSecurity`, implemented in `src/adapters/infrastructure/crypto/web-crypto-invitation-token-security.ts` |
| `src/domain/social-auth.ts` | Social identity and policy | OAuth state hashing in `src/adapters/infrastructure/crypto/web-crypto-oauth-state-security.ts`; provider encoding in `src/adapters/infrastructure/social-auth/google-social-auth.ts` |

Sharing an implementation does not mean merging purposes: declare distinct operations or interfaces for sessions, CSRF, verification, recovery, invitations, and OAuth state. Preserve all existing formats and prefixes; the session hash and CSRF proof are not interchangeable.

Extract functions that parse JSON, form controls, query strings, or the versioned cursor into `src/adapters/http/validation/`. Reusable email, phone, password, name, and date rules remain in domain. Application must apply those rules to every input, including inputs from a new non-HTTP adapter.

## Application contracts and changes

### Extracting existing ports

Services remain in `src/application/`. Extract their contracts into `src/application/ports/outgoing/`; declare their inputs in `src/application/ports/incoming/`, grouped by functionality.

| Current service | Contracts to extract or use |
| --- | --- |
| `authentication-service.ts` | `CredentialStore` → `credential-store.ts`; `PasswordHasher` → `password-hasher.ts` |
| `session-service.ts` | `SessionStore` → `session-store.ts`; model → `models/session.ts` |
| `profile-service.ts` | `ProfileStore` → `profile-store.ts` |
| `auth-rate-limiter.ts` | `AuthCounterStore` → `auth-counter-store.ts`; `AuthRateKeyHasher` → `auth-rate-key-hasher.ts` |
| `email-verification-service.ts` | `EmailVerificationStore` → `verification-store.ts`; sender → `message-senders.ts` |
| `password-recovery-service.ts` | `PasswordRecoveryStore` → `recovery-store.ts`; sender → `message-senders.ts` |
| `social-auth-service.ts` | `SocialIdentityStore` → `social-identity-store.ts` |
| `group-service.ts` | `GroupStore` → `group-store.ts` |
| `invitation-service.ts` | `InvitationStore` and `InvitationLimiter` → `invitation-store.ts`; sender → `message-senders.ts` |
| `invitation-management-service.ts` | `InvitationManagementStore` → `invitation-store.ts` |
| `member-service.ts` | `MemberStore` → `member-store.ts`; `MemberRedraws` orchestration in the incoming event contract |
| `event-service.ts` | `EventStore` → `event-store.ts` |
| `event-lifecycle-service.ts` | `EventLifecycleStore` → `event-lifecycle-store.ts`; protected assignment → `models/protected-assignment.ts` |
| `recipient-service.ts` | `RecipientStore`, selection, and result → `recipient-store.ts` |
| `scheduled-event-service.ts` | `EventProcessingStore` → `event-processing-store.ts`; `ScheduledEventLifecycle` in the incoming event contract |
| `draw-notification-service.ts` | `DrawNotificationStore` → `draw-notification-store.ts`; sender → `message-senders.ts` |
| `mail-delivery.ts` | Move contract and message to `ports/outgoing/mail-delivery.ts`; error → `errors/delivery-errors.ts` |

`Account` and shared account models live in `src/application/models/account.ts`. `account-store.ts` defines the current-account read required by `CurrentAccountService`. Session HTTP handlers now depend on incoming session/current-account contracts and no longer import persistence types; D1 lookup remains behind `AccountsRepository`.

Declare key-unavailability, account-conflict, and delivery errors in application, without HTTP status codes or provider details. The HTTP adapter maps these errors to the existing public contract, including `{ code, fields }` and Spanish messages. Unknown SQL errors propagate: do not indiscriminately convert them into uniqueness conflicts.

### Cryptography and platform services

Application receives the required recipient protection, token operations, `Clock`, `IdGenerator`, and random source. The core stops using `crypto`, `fetch`, `CryptoKey`, `Date.now`, and global configuration. Preserve the clock injection already present in several services and extend it where necessary.

Create `src/adapters/infrastructure/runtime/system-clock.ts` and `src/adapters/infrastructure/runtime/uuid-generator.ts` as implementations of the corresponding application ports. Inject clock and ID generator into authentication, event, and group creation, the ID generator into draw creation and notification lease claims, and the clock into session issuance/authentication, social identity linking, invitation issuance/acceptance and management, member removal, scheduled event processing, event lifecycle, email verification, profile updates, draw notification and password recovery processing, and rate limiting; inject runtime services into remaining use cases in subsequent approved units. Do not move these decisions into repositories.

The protection port receives the `{ drawId, giverId }` scope and data or envelopes, never Web Crypto keys. Its implementation preserves AES-GCM, the HMAC index, authenticated bytes, IVs, identifiers, and reads using retained keys. Keep the limit of 16 concurrent encryption operations and deferred key loading: operations that do not require encryption must continue to work without write-key configuration.

`drawRecipients` receives `RandomIndex` explicitly and retains Fisher-Yates with rejection of permutations containing fixed points. Do not change the algorithm or re-encrypt data during extraction.

### Social authentication

`src/application/start-social-auth-service.ts` orchestrates OAuth provider configuration, random state creation and hashing through `OAuthStateSecurity`, persistence through `OAuthStateStore`, and provider authorization URL creation through `SocialProvider`. `src/application/complete-social-auth-service.ts` now coordinates browser binding, active-state checks, provider exchange, one-time state consumption, identity resolution, and session issuance through injected contracts. The infrastructure security adapter preserves the existing 32-byte URL-safe state and SHA-256 URL-safe state hash.

The initiation and callback use cases orchestrate state creation, provider exchange, identity resolution, and session issuance. The HTTP adapter reads parameters and cookies and presents redirects, cookies, and safe errors; it does not call repositories or providers directly. Preserve the existing ordering, expiration rules, redirects, and use of `SessionService`.

HTTP parses parameters and cookies and constructs responses. Google validates provider credentials and the verified email claim. Express linking policy in domain/application while retaining the observed account, email, and verification conditions in the SQL write. Do not replace them with a preliminary read without concurrency control.

### Legacy draw persistence

`src/adapters/persistence/d1/draw-repository.ts` must no longer perform encryption. Adapt its consumers and fixtures to encrypt through an external collaborator before storage, or temporarily retain a compatibility facade composed outside the repository. Persistence receives protected envelopes and does not import another adapter.

Preserve tests for historical data, replacement rejection, and rollback. Do not expose internal provisioning or historical lookup methods through public routes or use them to replace the current lifecycle. Review consumers before removing an internal signature; do not delete tests to simplify relocation.

## Required functional and transactional guarantees

| Operation | Guarantee required of any persistence adapter |
| --- | --- |
| Registration | Atomic account and credential creation; no session issuance |
| Login | Verification of an old password cannot issue a session after credential invalidation |
| Profile | Update conditioned on observed data; email changes invalidate challenges and verification |
| Password | Atomic credential change and revocation of all sessions |
| Recovery | Atomic single-use consumption, credential creation or update, and revocation, including credentialless accounts covered by `0014` |
| Invitations | Authorization during the write; atomic consumption and membership insertion; send failure invalidates only the corresponding challenge |
| Member removal | Atomic cancellations and membership deletion; revoke access and preserve closed snapshots |
| Draw | Complete publication conditioned on ownership, membership revision, and event state |
| Closure | Atomic closure and notification enqueueing; previous closure remains immutable |
| Recipient | Read only the caller's assignment; revalidate permissions and version after decryption |
| Jobs | Retries fenced by version and revision; never recreate completed work |
| Notifications | Claims, acceptance, and failures fenced by token; cancel pending notifications on member removal |

Triggers in `0010`, `0011`, and `0012` implement part of these guarantees. Preserve them in D1. A replacement database must provide equivalent behavior and pass the contract tests, even if it uses different mechanisms.

Also preserve these contracts:

- Actor identity derived from a verified session; the `__Host-tocaregalo_session` cookie with its current attributes; exact HTTPS Origin and session-bound CSRF according to each endpoint.
- Passwords of at least six Unicode code points, without new rules, normalization, trimming, or a maximum; current phone normalization and local prefix behavior.
- Unverified accounts may log in; recovery and verification remain separate processes.
- Existing HTTP status codes and bodies, field errors, methods, headers, body-size limits, and safe error handling.
- Keyset pagination with a default of 20, a maximum of 50, and one lookahead row, using the same formats and ordering. The two uses of `OFFSET 2` to check for at least three members are not OFFSET pagination and must not be treated as such.
- Draws include all members, with a minimum of three; reuse the current draw; preserve immutable creation timestamps and closed snapshots.
- Up to three attempts on publication conflict; up to 20 redraws after removal. A 503 may occur after removal has already committed.
- Cron runs every minute with batches of 20 closures, 20 redraws, and 20 notifications; event retries after 1, 2, 4, 8, and 15 minutes; email leases of 120 seconds and a maximum of six known failures with the existing delays.
- Aggregate logs without PII, keys, tokens, or assignments; do not promise exactly-once delivery.
- Durable closure notifications; recovery through `waitUntil` and other sends retain their current semantics. Do not convert them to an outbox as part of this refactoring.
- Same-origin API and assets, public/private routing, SEO, genuine 404 responses, and existing `Cache-Control: no-store` behavior.

Replacing D1, Resend, or Worker requires a new adapter and composition wiring, without changes to domain or use cases. This independence does not remove the cost of data migration, equivalent transaction implementation, or validation of a replacement provider.

## Configuration and references affected by relocation

| File or area | Implementation adjustment |
| --- | --- |
| `src/worker.ts` | Retain the entry point; delegate construction to `src/bootstrap/` and routing to the HTTP adapter |
| `src/bootstrap/configuration.ts` | Parse the platform environment without passing it into the core or turning optional keys into global failures |
| `tsconfig.json` | Replace old directory globs with `src/adapters/**/*.ts` and include `src/bootstrap/**/*.ts`, preserving the correct Node/Worker scope |
| `tsconfig.worker.json` | Retain coverage of `src/**/*.ts`; check new composition modules with Worker types |
| `tsconfig.core.json` | Isolate domain/application type checking from Node, DOM, and Cloudflare globals; `npm run typecheck` runs it before Node, Worker, and frontend type checks |
| `tests/*.test.ts` and `tests/*.integration.test.ts` | Update adapter, contract, and helper imports without weakening assertions |
| `tests/helpers/migrations.ts` | Change the `PersistenceDatabase` import to `../../src/adapters/persistence/d1/d1.ts`; preserve correct trigger parsing |
| `package.json` | Include architecture checks and core type checking in commands executed by CI |
| New tests in subdirectories | Include them explicitly in test discovery: `tests/*.test.ts` does not itself include `tests/architecture/` or `tests/contracts/` |
| `.github/workflows/validate.yml` | Preserve local commands, packaging, and coverage of new checks without deployment |
| `wrangler.jsonc`, `wrangler.site.jsonc`, `wrangler.production.jsonc` | Preserve `main: src/worker.ts`, bindings, Cron, and semantics; do not change targets or resources |
| `scripts/build-sites.mjs` | Retain the `src/worker.ts` import; verify that it bundles the new graph |
| `scripts/validate-sites.mjs` | Preserve artifact validation covering the API and handlers |
| `README.md` and `MEMORY.md` | Update paths and inventory as each relocation is applied; include `0014` in the migration inventory and correct contradictory historical statements |
| `docs/deployment.md` and QA documentation | Correct links to relocated sources where present; preserve historical QA evidence |
| `AGENTS.md` | Apply the target block in the next section when implementing the architecture |

During relocation, search for references in static imports, build entry points, fixtures, and documentation. Update every consumer before removing the old location. Do not maintain diverging implementations in the old and new directories.

## Proposed AGENTS.md wording for implementation

The following target wording was applied to the root `AGENTS.md`. Existing deviations are tracked there and in the remaining backend tasks. All other sections and their invariants remain in force.

```markdown
## Stack & layer boundaries

- **Stack:** TypeScript + Vue 3 + Bootstrap 5 in `frontend/` (TS 6 via `frontend/typecheck.cjs`); TypeScript 7 Worker API in `src/`, Cloudflare D1 migrations in `migrations/`, and Resend HTTPS implemented in `src/adapters/infrastructure/mail/`. Install through the root lockfile with `npm ci`; retain Node >=24 and explicit `.ts` imports with erasable TypeScript.
- **Scope and sequence:** Refactor the backend first. Extract framework-independent frontend coordination in a second phase. Preserve current public contracts, behavior, security, transaction guarantees, algorithms, batch sizes, retries and capacity limits. Do not introduce scaling or product changes as part of this refactor.
- **Domain (`src/domain/`):** Keep business values, rules, policies and algorithms pure. Do not import application, adapters, framework/provider packages or platform types. Do not perform I/O, read environment configuration, use Web Crypto or read the global clock. Receive nondeterministic inputs explicitly.
- **Application (`src/application/`):** Implement use cases and declare incoming ports in `ports/incoming/` and outgoing ports in `ports/outgoing/`. Keep shared application models in `models/` and neutral errors in `errors/`. Depend only on domain and application modules, including for type-only imports. Do not depend on HTTP, SQL, D1, Cloudflare, Vue, provider SDKs or concrete adapters. Validate use-case inputs with domain rules regardless of the calling adapter.
- **HTTP (`src/adapters/http/`):** Interpret requests and present responses, cookies, redirects and safe field errors. Apply endpoint-specific transport security and invoke incoming application contracts. Do not import repositories, provider clients, concrete mail transports or key-loading implementations. Preserve each endpoint's existing authentication, Origin and CSRF requirements.
- **Persistence (`src/adapters/persistence/d1/`):** Implement outgoing application ports with D1 SQL and map persisted representations to neutral models. Keep `d1.ts` internal to this adapter. Enforce authorization, credential currency, optimistic concurrency and atomic side effects in the transaction that commits the operation. Do not import one repository from another or perform encryption or provider calls in repositories. Preserve existing schemas, triggers, rollback and historical-data behavior.
- **Infrastructure (`src/adapters/infrastructure/`):** Implement cryptography and password hashing in `crypto/`, email templates/senders and Resend in `mail/`, Google in `social-auth/`, and clock/ID services in `runtime/`. Implement application ports without exposing provider details or `CryptoKey` to the core. Compose dependencies through injected ports rather than importing another adapter's implementation.
- **Composition (`src/bootstrap/`):** Parse platform configuration and connect concrete adapters to use cases. `src/bootstrap/http-application.ts` resolves HTTP routes, shares the request session service, dispatches to focused route-composition modules, and applies the fail-closed error boundary. `src/worker.ts` retains only the Worker entry points for `fetch` and `scheduled`; its environment contract is declared in `src/bootstrap/environment.ts`. Preserve deferred loading of secrets so unrelated operations remain available.
- **Frontend (`frontend/`):** Retain current Vue components, domain clients and one shared in-memory-CSRF `HttpClient` per app instance during the backend phase. In phase two, place framework-independent models, ports and controllers in `frontend/src/application/`, HTTP/browser implementations in `frontend/src/adapters/`, and Vue presentation in `frontend/src/presentation/vue/`. Preserve stale-response fences, private-state clearing, accessibility and reconciliation without automatic retries of ambiguous mutations.
- **Architecture checks:** Enforce dependency direction for runtime and type-only imports, reject cross-layer cycles, and typecheck domain/application without Node, DOM or Cloudflare globals. Include architecture and contract tests in the test commands actually run by CI. Keyset pagination must not use OFFSET; a bounded existence check for a minimum member count is not pagination.
- **Code & test style:** Avoid `any`, unsafe casts, broad exception swallowing and speculative abstractions. Keep focused behavioral, security, concurrency and rollback tests; do not remove passing tests to simplify the refactor.
```

The frontend invariants section may retain current client names during the backend phase. Update their paths when relocating them in phase two. In the groups section, interpret the `OFFSET` rule as a pagination restriction; any revision must preserve the prohibition on offset-based pagination.

## Backend implementation plan

| Step | Main files | Outcome and acceptance criteria |
| --- | --- | --- |
| 1. Characterize contracts | Existing tests, new contract tests | Establish formats, errors, and atomic effects before moving responsibilities |
| 2. Extract contracts | `src/application/ports/`, `models/`, `errors/`, and services | Preserve behavior with neutral models and errors; explicit inputs |
| 3. Relocate adapters | `src/adapters/`, source and test imports, configuration | Update all consumers; no duplicated logic or repository-to-repository imports |
| 4. Extract mechanisms | Cryptographic domain modules, `adapters/infrastructure/crypto/`, services | Pure core and compatibility with existing tokens and envelopes |
| 5. Complete use cases | OAuth, sessions, accounts, and adoption policy | HTTP without direct persistence/provider access; concurrent revalidation intact |
| 6. Separate validation and legacy persistence | HTTP validators, policies, event and draw repositories | Same public inputs and errors; persistence receives already encrypted envelopes |
| 7. Consolidate composition | `src/bootstrap/`, `src/worker.ts`, HTTP router | Same HTTP, Cron, key-loading, and `waitUntil` behavior |
| 8. Enforce and document | Checks, CI commands, `AGENTS.md`, `README.md`, `MEMORY.md` | Enforced boundaries and documentation consistent with the code |

This sequence allows brief transitional states, but each delivery must compile and pass its checks. Do not remove an existing adapter until its consumers have been updated, or enable a final enforcement rule before completing the corresponding migration.

Required tests:

- Pure domain tests with explicit randomness and time inputs.
- Use cases with deterministic fake ports, without SQL, networking, or real cryptography.
- Cryptographic adapters with known test vectors, purpose separation, rotation, and compatibility with historical envelopes.
- OAuth with invalid/expired/consumed state, unverified email, and concurrent changes to account-adoption data.
- Persistence contracts covering permissions, versions, rollback, single-use consumption, and trigger effects.
- Regressions for partially completed removal, private reads during membership changes, and concurrent email leases.
- Architecture checks covering type-only imports and actual execution through CI commands.
- Worker/D1 integration and hosting artifacts using the new import graph.

After each delivery, run `npm test`, `npm run typecheck`, and `git diff --check`. Run `npm run build:site` when changing frontend, Worker, routing, or build configuration. If the Sites bundle graph changes, also run `npm run build:chatgpt-sites` and `npm run validate:chatgpt-sites`. Do not deploy, run migrations against persistent/remote databases, or send real email.

## Frontend phase two

The future structure will be:

```text
frontend/src/
├── application/
│   ├── models/
│   ├── ports/
│   └── controllers/
├── adapters/
│   ├── http/
│   └── browser/
├── presentation/
│   └── vue/
├── main.ts
└── style.css
```

Extract models and ports from `api.ts` and the feature-specific clients into `application/`. Move client and transport implementations to `adapters/http/`. Separate navigation and `location.assign` into `adapters/browser/`. Keep client construction in the composition root for each app instance.

Extract reusable orchestration from `App.vue`, `GroupDetail.vue`, `EventLifecycle.vue`, `PrivateRecipient.vue`, other forms, and `use-page.ts` into controllers. Vue retains rendering, reactivity, visual lifecycle management, accessibility, and focus. Controllers preserve stale-response invalidation, private-state clearing, exclusion of concurrent operations, and read-based reconciliation after uncertain outcomes.

Controller tests must run without Vue or the DOM. Existing component and client tests retain integration coverage. React could replace presentation and reactive integration while reusing these controllers and the independent transport.

## Completion criteria and scope limits

The backend phase is complete when all adapters are under `src/adapters/`, domain and application have no external technical dependencies, HTTP invokes use cases, transactional guarantees remain intact, checks enforce boundaries, and tests, type checking, and packaging pass. Frontend separation belongs to phase two and does not block backend completion.

The work preserves the current cost of complete snapshots and batches that grow with participant count, bounded concurrent encryption, and Cron and email limits. It does not set new maximums or certify a 60-second closure latency or unlimited capacity. A subsequent capacity project will require measurable targets and load testing before changing these mechanisms.

The adapter relocation is complete. Remaining backend tasks are listed in the plan above and require approval between tasks as requested. The frontend extraction remains phase two.
