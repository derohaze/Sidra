# SIDRA — Agent Handoff

> Read this first, then `MASTER-PLAN.md` (scope/status) and `SECURITY-FINDINGS.md` (findings/evidence).
> Evidence commands and results live in `TEST-MATRIX.md`. No worktrees, branches, commits, pushes or deployments were made.

## Current state

| Phase | State | Notes |
|---|---|---|
| 0 Baseline & threat model | `[~]` | Inventory and threat model documented; full baseline commands were not completed. |
| 1 Premium entitlement | `[x]` | SIDRA-001, SIDRA-002 (client), SIDRA-003 fixed with passing tests. Preserve these. |
| 2 Streaming enforcement | `[~]` **BLOCKED** | P2P closed for non-entitled accounts and the webhook ceiling fails closed, but LiveKit track geometry is publisher-declared and exposes no FPS: strict media enforcement still needs a trusted pipeline. Do not mark complete. |
| 3 Billing lifecycle | `[x]` | Audits complete (45 suites / 726 tests passing); SIDRA-005 and SIDRA-006 fixed. RS-02 remains mitigated, not eliminated. |
| 4 Admin & identity | `[x]` | SIDRA-007, SIDRA-008 fixed with passing tests; CSRF and ACL regression tests added. Preserve these. |
| 5 Application security | `[~]` | SIDRA-009 fixed. API surfaces, four gateway authorization paths and the Electron boundary reviewed; exhaustive permission tracing and the full gateway audit remain. |
| 6 Infrastructure / CI | `[~]` | SIDRA-010 fixed. Helm hardening, CI pinning/permissions and the pnpm audit reviewed; image scanning, Cargo/Erlang audits, reachable upgrades and repository settings remain. |
| 7 Refactoring | `[~]` | Free-tier constants and entitlement reason codes consolidated. |
| 8 Final validation | `[ ]` | Not started. |

**The project is not production-ready.** Critical media enforcement (Phase 2) is unresolved.

## Environment

- Windows checkout at `D:\Haze\sidra`, branch `main`, Node `v24.17.0`, pnpm `11.27.0`.
- The checked-in `node_modules` came from a Linux container (`storeDir: /workspaces/sidra/...`) and every workspace symlink was dangling. Dependencies were rebuilt from the committed lockfile:

  ```
  CI=true pnpm install --frozen-lockfile --ignore-scripts
  ```

  No lockfile or manifest changed. `--ignore-scripts` skips native/postinstall builds; the suites below do not need them.
- Vitest writes `services/api/test-results.json` on each run; it is ignored by git, do not commit it.
- `apps/web` `tsc --noEmit` fails on a pre-existing unused variable in `src/features/app/components/setup/SelfHostedSetupWizardGate.tsx:177`. It is unrelated to the security work; do not treat it as a regression and do not “fix” it unless asked.

## Verification commands

```bash
# Phase 1 regression set
cd services/api
./node_modules/.bin/vitest run \
  src/api/user/UserHelpers.test.ts \
  src/api/limits/InstancePremiumModeCache.test.ts \
  src/api/infrastructure/tests/LiveKitWebhookService.test.ts \
  src/api/infrastructure/tests/LiveKitService.test.ts

# Phase 3 billing set
./node_modules/.bin/vitest run src/api/stripe/tests src/api/store_billing/tests

# Typecheck
./node_modules/.bin/tsc --noEmit

# Web entitlement test
cd ../../apps/web
./node_modules/.bin/vitest run src/features/voice/utils/VideoQualityEntitlement.test.ts
```

```bash
# Phase 6 deployment-config regression (SIDRA-010)
cd packages/config
./node_modules/.bin/vitest run src/__tests__/DeployEnvCoverage.test.ts src/__tests__/HelmChartParity.test.ts
./node_modules/.bin/tsc --noEmit
```

```bash
# Phase 4 admin set (API)
./node_modules/.bin/vitest run src/api/admin/tests
./node_modules/.bin/vitest run \
  src/api/admin/tests/AdminSetUserAclsValidation.test.ts \
  src/api/admin/tests/AdminApiKeyAuthentication.test.ts \
  src/api/admin/tests/SecurityAccessControl.test.ts \
  src/api/admin/tests/AdminEndpointsAuthorization.test.ts

# Phase 4 admin crate (Rust, from the repo root)
cargo test -p sidra_admin --lib
```

Latest results: 45/45 Phase 1 tests, 28/28 UserHelpers (after SIDRA-005), 726/726 billing/store/UserHelpers tests (after SIDRA-006), 4/4 web tests, API typecheck exit 0. Phase 4: 482/482 admin API tests across 69 files (the 3 stale `InstanceConfigBilling` cases were corrected, not skipped), 25/25 targeted authorization tests, 140/140 `sidra_admin` tests, 3/3 route-coverage tests. Phase 2 controls: 128/128 voice and infrastructure tests. Phase 5: 4/4 attachment authorization tests (SIDRA-009), 7/7 combined with the route-coverage suite. Phase 6: 11/11 `packages/config` deployment tests and `tsc --noEmit` exit 0 after the SIDRA-010 fix.

## Phase 1 — preserve

- `InstancePremiumModeCache` starts at `mirror` (fail closed) and is covered by an isolated module-registry test.
- `hasHigherVideoQuality()` is gated only by the resolved `feature_higher_video_quality` limit; the P2P transport short-circuit is gone.
- `evaluatePremiumEntitlement()` returns `{isPremium, reason}` with a closed reason set; `checkIsPremium()` and `checkHasActivePaidPremium()` delegate to it.
- Free-tier video ceiling constants live in `packages/constants/src/LimitConstants.ts` and are shared by the client clamp and the server webhook check.

## Phase 2 — what is done and what is still required (do not mark complete)

Done in this session:

- `LiveKitWebhookService` checks `SCREEN_SHARE` **and `CAMERA`** publishes against live entitlement, retries a failing entitlement read once, then **mutes** (fail closed); non-entitled tracks with unknown geometry are muted too.
- `VoiceService.decideVoiceP2p` refuses P2P for non-premium accounts, so Free media is relayed through the SFU where the ceiling check runs. Audio/video calls still work, relayed.
- Tests: 15 webhook ceiling cases and 12 P2P grant cases.

Still required:

1. **Strict media enforcement.** LiveKit's `TrackInfo.width/height` come from the publisher's `AddTrackRequest` (metadata, not measured media), `TrackInfo` has no FPS, and no grant/RoomConfiguration/RoomService setting caps either. A modified client can understate geometry and publish 720p at 60/90/120 FPS. The webhook is best-effort only.
2. **Trusted pipeline.** Smallest viable: LiveKit Ingress with a 1280×720 / 30 FPS transcode profile, republishing the capped track into the room (raw client track never forwarded). Alternatives: server-side `@livekit/rtc-node` republisher, or an SFU publish-policy fork. See `MASTER-PLAN.md` Phase 2.
3. **Mid-session revocation.** No webhook fires when premium lapses; add a periodic room→participant→track re-check (extend `ILiveKitService.listParticipants` beyond identities) or re-evaluate on a timer.
4. **Real-SFU verification.** A modified Free publisher sending 1080p while declaring 720p must be capped; 720p@60 capped to 30; Premium untouched; reconnects/republishes re-capped; mid-session revocation stops over-ceiling media. Not run — no LiveKit instance in this environment.

## Phase 3 — complete, residual risks

- **SIDRA-006 / RS-01 resolved:** the approved refund policy is enforced in `RefundRevocationPolicy` and `StripeDisputeWebhookHandler`. A full refund of the current paid period revokes; partial refunds do not; older-period refunds never touch a newer subscription; unattributable refunds fail closed. Invoice attribution matches the charge/payment intent against invoice payment rows because the pinned Stripe API no longer exposes `Charge.invoice`.
- **RS-02:** out-of-order subscription events can transiently re-grant access until the reconciliation sweep repairs it. Mitigated, not eliminated.
- RS-03/RS-04 are accepted with rationale; RS-05 is low.

See `SECURITY-FINDINGS.md` §Phase 3 residual risks for the current table.

## Phase 4 — complete, residual risks

- **SIDRA-007 resolved:** `PUT /admin/users/:id/acls` now requires the actor to hold every active ACL the target already holds, in addition to every ACL being granted, so a holder of `acl:set:user` can no longer strip a wildcard superadmin. Retired ACL strings are ignored by that comparison.
- **SIDRA-008 resolved:** admin API key authentication now refuses a closed or actively banned owner, matching the session and bearer-token predicate. The key's ACLs are still re-checked against the owner's current ACLs on every request.
- **Verified:** all 119 `/admin/**` routes carry `requireAdminACL`/`requireAnyAdminACL`; CSRF requires a matching Origin plus a per-user HMAC token on unsafe methods; OAuth `state` is signed and bound to a per-login verifier; the session cookie is `HttpOnly`, `SameSite=Lax`, `Secure` when configured, and age-capped server-side.
- RS-06/RS-07/RS-08 are accepted with rationale (stateless admin session, no PKCE on the confidential admin client, fixed key ACL snapshot). See `SECURITY-FINDINGS.md` §Phase 4 residual risks.
- **InstanceConfigBilling resolved:** the 3 self-hosted tests were stale against the intended `mirror` default. They now opt into `everyone` before asserting the billing rejection, expect `mirror` after a failed transition, and mock the pre-write policy re-read with `everyone`. All 15 pass; no assertion was weakened.
- **Admin route coverage is now enforced by a test:** `src/api/admin/tests/AdminRouteAclCoverage.test.ts` enumerates the mounted route table and requires every `/admin/**` route to answer 401 unauthenticated and 403 with `MISSING_PERMISSIONS`/`MISSING_ACL` for a signed-in non-admin. A new admin route without ACL middleware fails the suite.

## Phase 5 — what was reviewed, what was not

- **SIDRA-009 fixed:** `POST /attachments/refresh-urls` re-signed any attachment URL without checking channel access. It now parses the channel id from the attachment storage key and requires `getChannelAuthenticated` (VIEW_CHANNEL / DM participant) before signing. Non-attachment URLs pass through unchanged. The outsider case returns `200` if the authorization loop is removed.
- Verified without changes: unfurl SSRF policy (loopback/link-local/private/encoded targets), `/dl/**` traversal and fixed-origin redirects, presigned upload permission and size checks, parameterised SQL, maud/React escaping, admin CSRF.
- **Gateway (targeted, 2026-10-21):** identify is IP-rate-limited and starts the session through the API, so guilds come from the authenticated account; `session_connection_guild` drops a guild the guild process reports as `not_member`; voice join requires VIEW_CHANNEL+CONNECT plus capacity/connection limits; member-list subscribe requires `can_view_channel` + `can_view_channel_members` and the list filters members by channel visibility. No defect found in those four paths. The call/DM paths, presence fan-out, cluster handoff and the Erlang suite were **not** covered (no `erl`/`rebar3` here).
- **Electron (2026-10-21):** `contextIsolation: true`, `nodeIntegration: false`, `webSecurity: true`, typed `contextBridge` API (no raw `ipcRenderer`), deny-by-default `setWindowOpenHandler`, external URLs through a protocol allowlist, navigation guards on the main and every child window, and theme file reads limited to paths from a native dialog. Residual: main window runs with `sandbox: false` (RS-10 note) and the theme allowlist is process-global.
- **Mass assignment (sampled):** 14 write paths; bodies are zod-validated and server-derived fields are applied after any spread. No unbounded `repo.update(body)` found. Not exhaustive.
- **Still not audited:** exhaustive guild/role permission tracing (2,000+ call sites) and WebSocket abuse/concurrency. Do not treat Phase 5 as complete.
- **Phase 6, done:** Helm workload hardening (non-root, seccomp, no privilege escalation, dropped capabilities, no service-account token), generated-and-preserved chart secrets, ingress-only NetworkPolicy, SHA-pinned actions with least-privilege `permissions`, safe `pull_request_target` usage, and `pnpm audit --prod` (0 critical / 8 high / 7 moderate / 1 low, triaged by reachability).
- **SIDRA-010 fixed:** `deploy/self-hosting/.env.example` prefilled every required secret with `CHANGE_ME`, which satisfied compose's `${VAR:?}` guards — a copied example booted with published admin-signing and RPC keys (244 resolved occurrences, verified with `docker compose config`). The required names are now empty, so compose refuses to start and names each one. Regression test: `packages/config/src/__tests__/DeployEnvCoverage.test.ts`. Existing installs must rotate (RS-14).
- **Phase 6, still open:** container-image scanning, `cargo audit`/Erlang advisories, upgrades for the reachable advisories (`sharp` for SVG asset decoding, `hono` defence in depth), `readOnlyRootFilesystem` on app workloads (RS-11), NetworkPolicy egress (RS-12), base-image digest pinning (RS-13), and the repository settings review (branch/tag protection, registry immutability) — settings were not inspected or changed.

## Conventions to keep

- Server-side state is authoritative. Do not accept client-supplied premium flags.
- Entitlement caches fail closed. Every new entitlement decision goes through `evaluatePremiumEntitlement()`.
- Webhook handlers must remain idempotent: claims, optimistic versioning and authoritative store re-fetch are the existing pattern; preserve them.
- Do not change branding, remove migrations, or introduce new frameworks.
- Update this file and `TEST-MATRIX.md` whenever a phase changes state.
