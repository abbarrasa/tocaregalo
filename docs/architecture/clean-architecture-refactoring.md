# Clean Architecture Refactoring Report for TocaRegalo

## Objective and approved decisions

TocaRegalo partially implements Clean Architecture. Its services already use numerous persistence and email ports, but the domain contains cryptographic mechanisms, HTTP directly orchestrates part of the OAuth flow, and some policies reside in repositories. The refactoring must correct these dependencies while preserving existing behavior.

The approved architectural decisions are:

1. Move HTTP, persistence, and infrastructure into a new `src/adapters/` hierarchy. Keep domain and application in `src/domain/` and `src/application/`, and place the composition root in `src/bootstrap/`.
2. Deliver the work in two phases: the backend first, followed by extraction of frontend orchestration independent of Vue. The first phase preserves the frontend's organization and behavior.
3. Preserve existing behavior and limits. Do not introduce new product limits, queues, services, algorithm changes, or capacity increases during this refactoring.

This report records the approved target, the completed backend phase, and the frontend phase now in progress. The initial audit below is historical context, not a description of current violations.

Current OAuth refactoring makes the configured `SocialProvider.id` the provider namespace for state and social identity persistence. Provider claims no longer carry a storage namespace, and application failure outcomes expose only `invalid` or `unavailable`, without Google/JWKS/configuration stages. Google remains the only configured provider and the public `/api/auth/google/start` and `/callback` routes are unchanged. Migration `0015_social_provider_neutral.sql` removes Google-only D1 checks while preserving existing Google rows, uniqueness, indexes, and account cascades. It does not configure or expose an additional provider.

## Initial findings and validation baseline (historical)

The initial audit covers commit `aeba3d3` on `dev`, with a clean working tree. Validation completed successfully: `npm test` with 186 backend tests and 119 frontend tests passing, `npm run test:unit`, `npm run typecheck`, and `git diff --check`. Miniflare required permission to open local sockets; the subsequent full test run passed. These results establish the audit baseline; they do not certify future changes or the production environment.

| Area | Finding at initial audit | Original refactoring target | Current status |
| --- | --- | --- |
| Application dependencies | Many services received `Store` contracts, senders, and `PasswordHasher` | Extract stable contracts and define use-case inputs | Implemented under `src/application/ports/` |
| Domain | Contained Web Crypto, keys, tokens, and transport formats | Separate pure policies from mechanisms and representation | Core isolation checked by `tsconfig.core.json` and architecture tests |
| OAuth | HTTP depended on Google and the state repository | Orchestrate initiation and callback in application through provider and state ports; namespace identities with the configured provider ID | Use cases and provider-neutral persistence implemented; public Google routes preserved |
| Models and errors | HTTP imported persistence types and infrastructure errors | Define technology-neutral contracts in application | Application models/errors and HTTP mapping implemented |
| Social account linking | Repository decided account adoption, rejection, and creation | Express policies in the core while preserving SQL revalidation | Use case orchestration and transactional D1 revalidation implemented |
| Persistence | Strong SQL, batch, and trigger guarantees | Make those guarantees explicit obligations of the ports | Preserved and covered by integration/contract tests |
| Legacy draw repository | Initial audit attributed cryptography and validation to persistence | Keep policy in core/application and persist protected envelopes | Repository persists protected envelopes; encryption happens before persistence in the lifecycle use case |
| Email | `MailDelivery` already decoupled Resend | Preserve the contract and reorganize implementations | Resend transport and senders are infrastructure adapters |
| Frontend | Separate transport; orchestration in Vue components and composables | Extract controllers in the second phase | Phase two remains pending |
| Architecture enforcement | Type checking did not enforce dependency boundaries | Add isolated core compilation and architecture checks | Core typecheck and architecture checks run in CI |

Existing services already implement use cases. A class per action, a dependency injection container, an ORM, and generic repositories are not required. Declaring an interface in a service file is not inherently a violation: extracting it improves organization, whereas removing external dependencies addresses coupling.

## Dependency rules

Social provider identity claims contain only verified provider data (`subject`, email, and display name). The configured `SocialProvider.id` supplies the stable namespace for OAuth state and `(provider, subject)` persistence. This keeps provider selection in composition while leaving the current Google routes and implementation intact. Migration `0015_social_provider_neutral.sql` removes Google-only checks from both social tables and preserves Google records, uniqueness, indexes, and account cascades; it does not add another provider or alter the public API.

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

HTTP parsing and validation are organized under `src/adapters/http/validation/`; request-specific headers, cookies, URLs, and malformed-identifier response mapping remain transport responsibilities. The router preserves endpoint precedence and session fallback. Dependency construction is under `src/bootstrap/`, including scheduled processing and focused authentication, session, OAuth, recipient, recovery, and verification composition. Recipient key loading remains deferred. `worker.ts` is the Cloudflare entry point and delegates to bootstrap while retaining Worker execution-context integration. HTTPS application-origin validation, exact Origin checks, session-bound CSRF, safe error presentation, and private JSON cache headers are implemented under `src/adapters/http/`.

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
| Former domain responsibility (no current `src/domain/recipient-protection.ts`) | Technology-neutral contracts in `src/application/models/protected-assignment.ts` and `src/application/ports/outgoing/recipient-protection.ts` | `src/adapters/infrastructure/crypto/web-crypto-recipient-protection.ts` |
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
| `session-service.ts` | `SessionStore` → `session-store.ts`; model → `models/session.ts`; session issuance → `ports/outgoing/session-issuer.ts` |
| `social-auth-service.ts` | Session issuance → `session-issuer.ts`; internal social login contract → `social-identity-login.ts` |
| `complete-social-auth-service.ts` | Social login collaborator → `social-identity-login.ts` |
| `profile-service.ts` | `ProfileStore` → `profile-store.ts` |
| `auth-rate-limiter.ts` | `AuthCounterStore` → `auth-counter-store.ts`; `AuthRateKeyHasher` → `auth-rate-key-hasher.ts` |
| `email-verification-service.ts` | `EmailVerificationStore` → `email-verification-store.ts`; sender → `verification-sender.ts` |
| `password-recovery-service.ts` | `PasswordRecoveryStore` → `recovery-store.ts`; sender → `message-senders.ts` |
| `social-auth-service.ts` | `SocialIdentityStore` → `social-identity-store.ts` |
| `group-service.ts` | `GroupStore` → `group-store.ts` |
| `invitation-service.ts` | `InvitationStore` → `invitation-store.ts`; limiter → `invitation-limiter.ts`; sender → invitation sender port |
| `invitation-management-service.ts` | `InvitationManagementStore` → `invitation-store.ts` |
| `member-service.ts` | `MemberStore` → `member-store.ts`; `MemberRedraws` orchestration in the incoming event contract |
| `event-service.ts` | `EventStore` → `event-store.ts` |
| `event-lifecycle-service.ts` | `EventLifecycleStore` → `event-lifecycle-store.ts`; protected assignment → `models/protected-assignment.ts` |
| `recipient-service.ts` | `RecipientStore`, selection, and result → `recipient-store.ts` |
| `scheduled-event-service.ts` | `EventProcessingStore` → `event-processing-store.ts`; `ScheduledEventLifecycle` in the incoming event contract |
| `draw-notification-service.ts` | `DrawNotificationStore` → `draw-notification-store.ts`; sender → `message-senders.ts` |
| `mail-delivery.ts` | Move contract and message to `ports/outgoing/mail-delivery.ts`; error → `errors/delivery-errors.ts` |

`Account` and shared account models live in `src/application/models/account.ts`. `account-store.ts` defines the current-account read required by `CurrentAccountService`. Session HTTP handlers now depend on incoming session/current-account contracts and no longer import persistence types; D1 lookup remains behind `AccountsRepository`.

When application use cases collaborate, they depend on application contracts rather than concrete service classes. `AuthenticationService` and `SocialAuthService` use `SessionIssuer`; `CompleteSocialAuthService` uses `SocialIdentityLogin`, implemented by `SocialAuthService` and composed in bootstrap.

Represent expected use-case failures as typed application errors without HTTP status codes or provider details. The HTTP adapter maps these errors to the existing public contract, including `{ code, fields }` and Spanish messages. Unknown SQL errors propagate: do not indiscriminately convert them into uniqueness conflicts or replace expected outcomes with generic `Error` instances.

### Cryptography and platform services

Application receives the required recipient protection, token operations, `Clock`, `IdGenerator`, and random source. The core stops using `crypto`, `fetch`, `CryptoKey`, `Date.now`, and global configuration. Preserve the clock injection already present in several services and extend it where necessary.

`SystemClock` and `UuidGenerator` implement the application runtime ports. Existing use cases receive the clock and ID generator they need through constructor injection; HTTP adapters and social-provider adapters also receive `Clock` when making time-dependent decisions. `SystemClock` is the only code allowed to read `Date.now()`. Repositories do not generate IDs or choose operation times.

The protection port receives the `{ drawId, giverId }` scope and data or envelopes, never Web Crypto keys. Its implementation preserves AES-GCM, the HMAC index, authenticated bytes, IVs, identifiers, and reads using retained keys. Keep the limit of 16 concurrent encryption operations and deferred key loading: operations that do not require encryption must continue to work without write-key configuration.

`drawRecipients` receives `RandomIndex` explicitly and retains Fisher-Yates with rejection of permutations containing fixed points. Do not change the algorithm or re-encrypt data during extraction.

### Social authentication

`src/application/start-social-auth-service.ts` orchestrates OAuth provider configuration, random state creation and hashing through `OAuthStateSecurity`, persistence through `OAuthStateStore`, and provider authorization URL creation through `SocialProvider`. The provider's configured `id` namespaces stored OAuth state. `src/application/complete-social-auth-service.ts` coordinates browser binding, active-state checks, provider exchange, one-time state consumption, identity resolution under that same provider ID, and session issuance through injected contracts. Provider claims carry no provider-specific storage key; provider failures cross the application port only as `invalid` or `unavailable`, while provider-specific stages remain in the adapter. Google ID-token expiration is checked against the injected clock. The infrastructure security adapter preserves the existing 32-byte URL-safe state and SHA-256 URL-safe state hash.

The initiation and callback use cases orchestrate state creation, provider exchange, identity resolution, and session issuance through application contracts. The HTTP adapter reads parameters and cookies and presents redirects, cookies, and safe errors; it does not call repositories or providers directly. Preserve the existing ordering, expiration rules, redirects, and session issuance semantics.

HTTP parses parameters and cookies and constructs responses. Google validates provider credentials and the verified email claim. Express linking policy in domain/application while retaining the observed account, email, and verification conditions in the SQL write. Do not replace them with a preliminary read without concurrency control.

### Draw persistence boundary

`EventLifecycleService` protects assignments through the injected `RecipientProtection` port before calling `EventLifecycleStore.publish`. `src/adapters/persistence/d1/draw-repository.ts` stores and retrieves `ProtectedAssignment` envelopes; it does not perform encryption or import another adapter. Keep historical-data, replacement-rejection, and rollback tests. Internal provisioning or historical lookup methods are not public routes and must not replace the current lifecycle.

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
| `README.md` and `MEMORY.md` | Update paths and inventory as each relocation is applied; include migrations through `0015` in the inventory and correct contradictory historical statements |
| `docs/deployment.md` and QA documentation | Correct links to relocated sources where present; preserve historical QA evidence |
| `AGENTS.md` | Apply the target block in the next section when implementing the architecture |

During relocation, search for references in static imports, build entry points, fixtures, and documentation. Update every consumer before removing the old location. Do not maintain diverging implementations in the old and new directories.

## Normative repository instructions

The root `AGENTS.md` is the authoritative instruction set for current layer boundaries, repository workflow, invariants, and validation commands. Keep this report as implementation status and architectural rationale rather than duplicating agent instructions. Runtime and type-only dependency directions and cross-layer cycles are checked by `tests/architecture/dependencies.test.ts`; core isolation is checked by `tsconfig.core.json` as part of `npm run typecheck`. CI also builds and validates the distributable site artifacts.

## Backend implementation plan

| Step | Main files | Outcome and acceptance criteria | Status |
| --- | --- | --- |
| 1. Characterize contracts | Existing tests, contract tests | Establish formats, errors, and atomic effects before moving responsibilities | Complete |
| 2. Extract contracts | `src/application/ports/`, `models/`, `errors/`, and services | Preserve behavior with neutral models and errors; explicit inputs | Complete |
| 3. Relocate adapters | `src/adapters/`, source and test imports, configuration | Update all consumers; no duplicated logic or repository-to-repository imports | Complete |
| 4. Extract mechanisms | Domain modules, `adapters/infrastructure/crypto/`, services | Pure core and compatibility with existing tokens and envelopes | Complete |
| 5. Complete use cases | OAuth, sessions, accounts, and adoption policy | HTTP without direct persistence/provider access; concurrent revalidation intact | Complete |
| 6. Separate validation and draw persistence | HTTP validators, policies, event and draw repositories | Same public inputs and errors; persistence receives protected envelopes | Complete |
| 7. Consolidate composition | `src/bootstrap/`, `src/worker.ts`, HTTP router | Same HTTP, Cron, key-loading, and `waitUntil` behavior | Complete |
| 8. Enforce and document | Checks, CI commands, `AGENTS.md`, `MEMORY.md`, this report | Enforced boundaries and documentation consistent with the code | Complete after this task's local validation |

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

## Frontend phase two (in progress)

The first frontend slice extracts shared pagination coordination to
`frontend/src/application/controllers/page-controller.ts` and the `Page<T>`
model to `frontend/src/application/models/pagination.ts`. The Vue composable in
`frontend/src/presentation/vue/use-page.ts` remains the presentation adapter: it owns reactive
state, lifecycle invalidation, and the existing 401/404 messaging while using
the framework-independent controller to fence stale page results. Four tests
exercise the controller under the Node environment without Vue or a DOM.

The second slice moves hash-route models and serialization to
`frontend/src/application/models/navigation.ts`, coordinates route transitions
in `frontend/src/application/controllers/navigation-controller.ts`, and defines
the browser port in `frontend/src/application/ports/outgoing/browser-navigation.ts`.
`frontend/src/adapters/browser/hash-navigation.ts` implements hash observation
and replacement, composed from `frontend/src/main.ts`. `App.vue` consumes the
controller and keeps rendering, focus, notices, and child lifecycle in Vue.
Controller tests run under Node; existing jsdom screen tests cover route
integration, busy-operation navigation fences, session exit, and invitation
acceptance.

The third slice moves API models, error kinds, and client contracts to
`frontend/src/application/models/`, `application/errors/`, and
`application/ports/outgoing/`. Concrete auth, group, invitation, event, lifecycle,
recipient, pagination, and shared HTTP implementations live in
`frontend/src/adapters/http/`; hash and OAuth redirects are implemented under
`adapters/browser/`. HTTP statuses become neutral application error kinds before
Vue presentation handles them. `frontend/src/bootstrap/clients.ts` composes one
shared CSRF-aware transport and all clients, and `main.ts` injects that set into
`App.vue`. Client contract tests retain route, request, parsing, and failure
coverage; a dependency test checks that application and Vue sources do not
import concrete adapters.

The frontend structure now in place is:

```text
frontend/src/
├── application/
│   ├── errors/
│   ├── models/
│   ├── ports/outgoing/
│   └── controllers/
├── adapters/
│   ├── http/
│   └── browser/
├── presentation/vue/
│   ├── App.vue
│   ├── use-page.ts
│   └── ... Vue components and presentation helpers
├── bootstrap/clients.ts
├── main.ts
└── style.css
```

The client and transport extraction is implemented. Remaining frontend phase work is to extract feature-specific coordination from Vue components into framework-independent application controllers while preserving presentation behavior and stale-response protections.

Extract reusable orchestration from `App.vue`, `GroupDetail.vue`, `EventLifecycle.vue`, `PrivateRecipient.vue`, other forms, and `use-page.ts` into controllers. Vue retains rendering, reactivity, visual lifecycle management, accessibility, and focus. Controllers preserve stale-response invalidation, private-state clearing, exclusion of concurrent operations, and read-based reconciliation after uncertain outcomes.

Controller tests must run without Vue or the DOM. Existing component and client tests retain integration coverage. React could replace presentation and reactive integration while reusing these controllers, application ports, and the independent HTTP transport.

## Completion criteria and scope limits

The backend phase is complete when all adapters are under `src/adapters/`, domain and application have no external technical dependencies, HTTP invokes use cases, transactional guarantees remain intact, checks enforce boundaries, and tests, type checking, and packaging pass. Frontend separation belongs to phase two and does not block backend completion.

The work preserves the current cost of complete snapshots and batches that grow with participant count, bounded concurrent encryption, and Cron and email limits. It does not set new maximums or certify a 60-second closure latency or unlimited capacity. A subsequent capacity project will require measurable targets and load testing before changing these mechanisms.

## Backend phase status

The backend architecture phase is implemented in the current working tree: adapters are under `src/adapters/`, composition is in `src/bootstrap/`, use cases depend on application ports, core dependency and import-cycle checks are active, and expected application outcomes use neutral typed errors. Draw protection occurs before D1 persistence. Existing routes, transaction guarantees, limits, and behavior are preserved by the implementation and regression suite. This status describes local source and test evidence only; it is not a deployment or production certification. Frontend phase two is underway: pagination and hash navigation have framework-independent controllers; HTTP client contracts, neutral errors, shared transport and OAuth redirect are now separated into application, adapters and bootstrap; feature-specific orchestration controllers remain pending.
