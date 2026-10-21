# SIDRA — Security Hardening, Premium Enforcement & Refactoring — Master Plan

> Status: living document. Only phases with passing evidence may be marked `[x]`.
> Authority: this file is the single source of truth for scope and status.
> Baseline commit: `72e7b236c846d30fc89df9a56b613d09cc27e914` (branch `main`, clean tree at start of work).

---

## Scope rules (apply to every phase)

- Work inside the existing checkout only. No worktrees, no new repositories, no branches, no commits.
- Preserve uncommitted user changes. Never `git reset --hard`, `git clean -fdx`, force checkout.
- Do not change branding, product name, domains, or user-facing identity.
- Do not delete migrations, user data, assets, or legitimate dependencies.
- Do not introduce a new framework or language.
- Every changed line must trace to a documented finding or an explicit task below.

---

## Repository classification (Phase 0 output)

Tracked files at baseline: **14,765**.

| Class | Location | Editable? |
|---|---|---|
| Application source | `apps/web`, `apps/admin`, `apps/desktop` | Yes |
| Service source | `services/api`, `services/realtime-gateway`, `services/media-proxy`, `services/app-proxy` | Yes |
| Shared packages | `packages/*` | Yes |
| Rust crates | `crates/*` | Yes |
| Developer tooling / CI | `tools/*`, `.github/workflows/*` | Yes (CI only after owner approval for settings) |
| Assets, fonts, localization | `assets/`, `apps/*/locales` | No (generated / binary) |
| Build output | `node_modules/`, `target/`, `_build/`, `dist/` | No (regenerable, never hand-edited) |
| Upstream sync records | `docs/upstream-sync` | Read-only evidence |

Package managers / build systems in use: pnpm workspace (`pnpm@11.27.0`), Cargo workspace, Erlang (`rebar3`), Biome + ESLint, Vitest, Rust test harness, `tools/ci` wrappers.

---

## Phase 0 — Baseline, inventory & threat model

Objective: evidence-based baseline before remediation.

- [x] Confirm repository root (`D:/Haze/sidra`), branch `main`, base SHA, clean tree.
- [x] Classify tracked files by area and editability.
- [x] Enumerate existing test/build entry points from `package.json` and workspace scripts.
- [~] Capture baseline results for `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm openapi:validate`.
- [x] Map the Free/Premium feature system end to end.
- [x] Map premium entitlement decision points and their caches.
- [~] Map admin authentication/authorization entry points.
- [~] Map voice/video/media publication workflows.
- [x] Document threat model actors and high-value assets (see `SECURITY-FINDINGS.md` §Threat model).

**Exit condition:** documented architecture, trusted baseline, attack-surface inventory, prioritized backlog.

**Known environment constraints:** the full workspace typecheck/lint runs invoke a Cargo-based dev runner and may take longer than a single instrumented command; results are recorded in `TEST-MATRIX.md` as they are produced. A command that cannot run in this environment is recorded as *not run*, never as *passed*.

---

## Phase 1 — Critical premium entitlement security

Objective: eliminate unintended Free access to paid-only limits and features.

Scope: `services/api/src/api/user/UserHelpers.ts`, `services/api/src/api/limits/*`, `services/api/src/api/constants/LimitConfig.ts`, `services/api/src/api/instance/InstanceConfigRepository.ts`, `packages/limits/*`, `packages/constants/src/LimitTierPerks.ts`, `services/api/src/api/stripe/services/PremiumStateService.ts`.

Tasks:

- [x] Trace `checkIsPremium()` through `LimitMatchContextBuilder` → `resolveLimits` → client `traits`.
- [x] Confirm the API response `traits` array is server-computed (`mapUserToPrivateResponse`), so the client cannot self-assign `premium`.
- [x] Confirm hosted (non-self-hosted) instances always build tiered limits regardless of stored `premium_mode`.
- [x] Finding SIDRA-001: `InstancePremiumModeCache` initialised to the permissive value `everyone` → fail-open before first config refresh.
- [x] Finding SIDRA-002: client-side premium video entitlement bypassed by a P2P session check (see Phase 2).
- [x] Finding SIDRA-003: entitlement decisions returned a boolean only, with no diagnostic reason, making the P2P/limit divergence hard to diagnose.
- [x] Verify expired-subscription, grace-period, gift, lifetime and override permutations with negative tests.

Security requirements:

- Server-side state is authoritative. Client-supplied premium flags are never trusted.
- Entitlement caches must fail closed.
- Every protected feature must resolve through one decision function.

Acceptance criteria:

- A Free user in a P2P voice session receives no premium-only video affordance.
- A hosted instance whose premium-mode cache has not refreshed does not treat users as premium.
- Entitlement decisions carry an inspectable reason.
- Negative tests exist and pass.

Tests: `services/api/src/api/user/UserHelpers.test.ts`, `services/api/src/api/limits/tests/*`, new `InstancePremiumModeCache` test.

**Phase status:** `[x]` completed — commands and results recorded in `TEST-MATRIX.md`.

Risks / rollback: changing the cache default from `everyone` to `mirror` means a self-hosted instance in `everyone` mode can be treated as `mirror` for the very short window before `LimitConfigService.initialize()` completes its first refresh. Rollback is a one-line revert in `InstancePremiumModeCache.ts`.

---

## Phase 2 — Streaming, WebRTC & LiveKit enforcement

Objective: make the 720p/30 FPS Free ceiling hold outside the happy-path UI.

Scope: `apps/web/src/features/voice/**`, `services/api/src/api/infrastructure/LiveKitService.ts`, `LiveKitWebhookService.ts`, `services/api/src/api/voice/**`.

Tasks:

- [x] Trace `hasHigherVideoQuality()` → `VoiceSettings.getScreenshareResolution/getVideoFrameRate` → `resolveStreamingModeSettings` → capture constraints and publish encoding.
- [x] Confirm the only client bypass is `isActiveVoiceChannelP2p()` in `hasHigherVideoQuality()`.
- [x] Remove the P2P bypass so Free users are clamped in P2P and SFU sessions alike.
- [x] Centralise the Free ceiling values in `packages/constants` so client clamp and server check cannot drift.
- [x] Enforce a server-side video ceiling for Free `SCREEN_SHARE` **and `CAMERA`** tracks on the LiveKit webhook `track_published` path.
- [x] Fail closed: retry the entitlement lookup once, then mute; mute non-entitled tracks reported with unknown geometry.
- [x] Close P2P for non-entitled accounts (`VoiceService.decideVoiceP2p`), so Free media is relayed through the SFU; calls still work.
- [ ] Strict media-level resolution and frame-rate enforcement (blocked: see below).
- [ ] Live media integration test against a real SFU (requires local LiveKit; not available in this environment).

**Verified technical limitation.** LiveKit's `TrackInfo` exposes `width`/`height`/`source`/`muted` but **not** frame rate, and its token grants, `RoomConfiguration` and `RoomService` API cannot cap resolution or FPS (protocol 1.51, server-sdk 2.19). In addition, `TrackInfo.width/height` are taken from the publisher's `AddTrackRequest`, so they are **publisher-declared metadata, not measured media**. Therefore:

1. The webhook mute is a best-effort, server-side control: it catches honest over-ceiling publishing and every republish/reconnect, but a modified client can understate geometry and keep publishing above 720p.
2. Frame rate cannot be enforced from the LiveKit control plane at all. A modified client can publish 720p at 60/90/120 FPS.
3. P2P is now refused for non-entitled accounts, removing the transport-level exception. Premium accounts that lapse mid-session keep their current track until they republish or reconnect.

**Phase status:** `[~]` **BLOCKED** — the client bypass, P2P transport exception and fail-open paths are closed, but strict resolution/FPS enforcement requires a trusted media pipeline (LiveKit Ingress transcoding, a server-side republisher, or an SFU publish-policy fork). It is not verified and must not be marked complete.

### What full Phase 2 resolution requires

1. **A trusted media path.** The smallest viable option is **LiveKit Ingress with transcoding**: Free screen share enters through a WHIP ingress configured with a 1280×720 / 30 FPS profile and the ingress republishes the capped track into the room, so the raw client track is never forwarded. Alternatives: a server-side `@livekit/rtc-node` participant that subscribes and republishes a capped layer (higher CPU/bandwidth), or an SFU publish-policy fork (no upstream hook exists).
2. **Mid-session revocation.** A periodic sweep (room → participants → tracks → entitlement) must re-evaluate active tracks, because no webhook fires when premium is revoked; `LiveKitService.listParticipants` currently returns identities only and would need to expose tracks.
3. **Frame rate.** Only the trusted media path above can enforce it; there is no metadata or grant that carries FPS.
4. **End-to-end verification.** A real LiveKit instance is needed to verify: a modified Free publisher sending 1080p while declaring 720p is capped; 720p@60 is capped to 30; a Premium publisher is untouched; reconnect/republish/quality change re-caps; mid-session revocation stops over-ceiling media. No LiveKit instance is available in this environment, so these tests are **not run**.

---

## Phase 3 — Billing, payments & premium lifecycle

Objective: verified, replay-safe subscription state.

- [x] Audit Stripe webhook signature verification and idempotency.
- [x] Audit App Store / Google Play notification verification.
- [x] Audit gift redemption, expiration and reversal.
- [x] Audit premium sweep / reconciliation queue for races.
- [x] Add regression tests for out-of-order and duplicate events.
- [x] SIDRA-005: reject a non-lifetime premium state with no recorded end (fail closed).
- [x] Resolve RS-01: approve and enforce the refund policy (full refund of the current paid period revokes; partial does not; cancellation without refund keeps the paid period; refunds for older periods never touch a newer subscription).
- [x] Attribute a refunded charge to its invoice despite `Charge.invoice`/`PaymentIntent.invoice` no longer existing in the pinned Stripe API version (match invoice payment rows, fail closed when unmatched).
- [x] Add regression tests for manual refunds, duplicate deliveries, refunds after renewal, older-period refunds and gift preservation.

**Phase status:** `[x]` complete with passing evidence (45 suites / 726 tests). Signature bypass, replay and duplicate application were not proven. Two defects were fixed: SIDRA-005 (perpetual non-lifetime entitlement) and SIDRA-006 (manual refunds left the paid period active). RS-02 (transient re-grant from out-of-order subscription snapshots) remains mitigated, not eliminated, and is recorded in `SECURITY-FINDINGS.md` §Phase 3 residual risks.

---

## Phase 4 — Administration & identity security

- [x] Inventory every privileged endpoint and its ACL check (119 `/admin/**` routes, 0 without `requireAdminACL`/`requireAnyAdminACL`).
- [x] Review the admin session cookie (HMAC-signed, Base64URL, contains an OAuth access token; `HttpOnly`, `SameSite=Lax`, optional `Secure`, 7-day server-side age check).
- [x] Inventory existing admin test coverage (`AdminEndpointsAuthorization`, `AdminApiKey*`, `LimitConfigPremiumModeSwitch`, `apps/admin/tests`, `apps/admin` Rust unit tests).
- [x] Test horizontal/vertical escalation and object-level authorization (ACL grants and strips, key ownership, key revocation across admins).
- [x] Review sessions, OAuth state, CSRF and permission checks (signed state bound to a per-login verifier; no PKCE on the confidential admin client — accepted, see RS-07).
- [x] SIDRA-007: refuse to rewrite the ACLs of an account holding permissions the actor lacks.
- [x] SIDRA-008: refuse admin API keys whose owner is banned or closed.
- [x] Add CSRF regression tests for missing, foreign and cross-user tokens.

**Phase status:** `[x]` complete with passing evidence (admin API suite 482/482 across 69 files; the 3 stale `InstanceConfigBilling` expectations were corrected against the intended self-hosted `mirror` policy; admin Rust crate 140/140; API typecheck exit 0). Route coverage is enforced by `AdminRouteAclCoverage.test.ts`: 119 `/admin/**` route+method pairs must answer 401 unauthenticated and 403 with an ACL denial code for a signed-in non-admin. Residual risks RS-06 (stateless admin session), RS-07 (no PKCE on the confidential admin client) and RS-08 (key ACL snapshot) are recorded in `SECURITY-FINDINGS.md` §Phase 4 residual risks.

---

## Phase 5 — Complete application security audit

- [x] Admin route authorization enforced by a runtime coverage test (Phase 4).
- [x] BOLA/IDOR: attachment URL re-signing now requires channel access (SIDRA-009); admin object access covered by Phase 4.
- [x] SSRF: unfurl network policy blocks loopback/link-local/private/encoded targets and re-validates redirects (existing tests verified).
- [x] Path traversal / open redirect: `/dl/**` normalisation and fixed origin verified.
- [x] Upload authorization and server-enforced size limits verified in `AttachmentUploadService`.
- [x] SQL injection review: parameterised values, internal identifiers only.
- [x] XSS/CSRF: maud escaping, React message rendering, admin CSRF tokens/tests.
- [x] Mass assignment: 14 request-to-persistence paths sampled (bans, channels, auth, admin config, store billing, user/guild settings). Bodies are zod-validated before use and server-derived fields are applied after the spread; no unbounded `repo.update(body)` found.
- [x] Realtime gateway authorization (targeted): identify rate limit and API-owned session start, server-side `not_member` guild rejection, VIEW_CHANNEL+CONNECT gate on voice join, permission gate on member-list subscribe.
- [x] Electron boundary: `contextIsolation`/`nodeIntegration`/`webSecurity`, typed preload API, deny-by-default window open, external-URL protocol allowlist, navigation guards on child windows, dialog-scoped theme file reads.
- [ ] Exhaustive guild/role permission tracing (2,000+ call sites) and WebSocket abuse/concurrency review.
- [ ] Exhaustive gateway audit (call/DM voice, presence fan-out, cluster handoff) and the Erlang test suite — no `erl`/`rebar3` in this environment.

**Phase status:** `[~]` in progress — the highest-risk API surfaces, the four gateway authorization paths and the Electron boundary are reviewed, and one High BOLA finding (SIDRA-009) is fixed with a regression test. Exhaustive permission tracing and the full gateway audit remain, so the phase is not complete.

---

## Phase 6 — Infrastructure, supply chain & CI

- [x] Secret-pattern scan of `deploy/**` and `.github/**` (private keys, AWS/GitHub/Stripe tokens): no stored secrets found; one Helm key-generation template is a false positive.
- [x] Container runtime: every service Dockerfile sets a non-root `USER`.
- [x] Container/security-context review: shared Helm helpers apply `runAsNonRoot`, `seccompProfile: RuntimeDefault`, `allowPrivilegeEscalation: false`, `capabilities.drop: [ALL]`, `automountServiceAccountToken: false`; the edge adds `readOnlyRootFilesystem`; ingress is default-deny and opt-in.
- [x] SIDRA-010: the self-hosting `.env.example` shipped `CHANGE_ME` for every required secret and compose accepted it, so a copied example booted with published signing keys and database password. Fixed; a regression test now refuses a non-empty literal for a required value.
- [x] CI review: all third-party actions SHA-pinned, explicit least-privilege `permissions`, `pull_request_target` limited to two workflows that never check out PR code, no untrusted `${{ }}` inside `run:`, no `curl | sh`.
- [x] Dependency audit (`pnpm audit --prod`): 0 critical / 8 high / 7 moderate / 1 low over 1,145 production dependencies, triaged by reachability in `SECURITY-FINDINGS.md`.
- [ ] Cargo and Erlang advisory scans (`cargo-audit` and the Erlang toolchain are not installed here).
- [ ] Container-image vulnerability scanning (no registry scanner available).
- [ ] Repository settings: branch protection, required reviews, tag protection and registry immutability were not inspected or changed; recommendations only.
- [ ] Dependency upgrades for the advisories triaged as reachable (`sharp` for the API, `hono` defence in depth). Applying them needs a native rebuild and the full suites, so they are recommendations, not changes.

**Phase status:** `[~]` — infrastructure, secrets handling, CI and the pnpm dependency audit are reviewed and one High deployment finding is fixed, but image scanning, the Cargo/Erlang audits, the reachable dependency upgrades and the repository settings remain.

---

## Phase 7 — Controlled refactoring

- [x] Remove duplicated Free-tier policy constants (client clamp vs. server ceiling) into one module.
- [x] Give premium entitlement an explicit reason code for diagnostics.
- [ ] Consolidate other duplicated authorization checks (not started).

**Phase status:** `[~]` in progress (bounded, verified items only).

---

## Phase 8 — Final validation & acceptance

- [ ] Full API test suite.
- [ ] Admin Rust tests.
- [ ] Web application tests.
- [ ] Gateway Erlang tests.
- [ ] Typecheck, lint, build, OpenAPI validation.
- [ ] Dependency and secret scanning.

**Phase status:** `[ ]` not started. Only targeted suites are executed in this session; see `TEST-MATRIX.md`.

---

## Global status summary

| Phase | Status |
|---|---|
| 0 Baseline & threat model | `[~]` |
| 1 Premium entitlement | `[x]` |
| 2 Streaming enforcement | `[~]` **BLOCKED** on media-level (resolution/FPS) enforcement |
| 3 Billing lifecycle | `[x]` |
| 4 Admin & identity | `[x]` |
| 5 Application security | `[~]` — surfaces and gateway/Electron paths reviewed, SIDRA-009 fixed; exhaustive permission tracing remains |
| 6 Infrastructure & CI | `[~]` — Helm/CI/pnpm audit reviewed, SIDRA-010 fixed; image scanning, Cargo/Erlang audits and upgrades remain |
| 7 Refactoring | `[~]` |
| 8 Final validation | `[ ]` |
