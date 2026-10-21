# SIDRA — Security Refactor Test Matrix

> Evidence log. A check is only recorded as **pass** with the command that produced it and its actual result.
> A check that could not run is recorded as **not run**, never as passed.

Environment: Windows checkout at `D:\Haze\sidra`, Node `v24.17.0`, pnpm `11.27.0`.

## Dependency state

The checked-in `node_modules` came from a Linux CI container (`storeDir: /workspaces/sidra/...`, virtual store absent), so every workspace symlink was dangling and no test runner could start. Dependencies were rebuilt from the committed lockfile:

```
CI=true pnpm install --frozen-lockfile --ignore-scripts
```

Result: `resolved 1706, reused 1703, downloaded 0, added 1706, done`. No lockfile or package manifest change. `--ignore-scripts` skips native/postinstall builds; the suites below do not require them.

## Targeted suites

| Date | Command | Result | Evidence |
|---|---|---|---|
| 2026-10-21 | `cd services/api && vitest run src/api/user/UserHelpers.test.ts src/api/limits/InstancePremiumModeCache.test.ts src/api/infrastructure/tests/LiveKitWebhookService.test.ts src/api/infrastructure/tests/LiveKitService.test.ts` | **pass** | `Test Files 4 passed (4)`, `Tests 45 passed (45)` — UserHelpers 25, InstancePremiumModeCache 2, LiveKitService 7, LiveKitWebhookService 11 |
| 2026-10-21 | `cd services/api && vitest run src/api/limits/tests` | **pass** | `Test Files 3 passed (3)`, `Tests 18 passed (18)` |
| 2026-10-21 | `cd apps/web && vitest run src/features/voice/utils/VideoQualityEntitlement.test.ts` | **pass** | `Test Files 1 passed (1)`, `Tests 4 passed (4)` |
| 2026-10-21 | `cd services/api && vitest run src/api/user/UserHelpers.test.ts` (after SIDRA-005) | **pass** | `Test Files 1 passed (1)`, `Tests 28 passed (28)` |
| 2026-10-21 | `cd services/api && vitest run src/api/stripe/tests src/api/store_billing/tests` | **pass** | `Test Files 42 passed (42)`, `Tests 684 passed (684)` |
| 2026-10-21 | `cd services/api && vitest run src/api/stripe/tests/RefundRevocationPolicy.test.ts src/api/stripe/tests/StripeWebhookRefundPolicy.test.ts` (SIDRA-006) | **pass** | `Test Files 2 passed (2)`, `Tests 14 passed (14)` — policy matrix 8, webhook scenarios 6 |
| 2026-10-21 | `cd services/api && vitest run src/api/stripe/tests src/api/store_billing/tests src/api/user/UserHelpers.test.ts` (after SIDRA-006) | **pass** | `Test Files 45 passed (45)`, `Tests 726 passed (726)` |
| 2026-10-21 | `cd services/api && vitest run src/api/admin/tests` (Phase 4) | **partial** | `Test Files 67 passed \| 1 failed (68)`, `Tests 476 passed \| 3 failed (479)`. All 3 failures were the `InstanceConfigBilling.test.ts` cases later corrected (see the pass row below and §Baseline failures); 476/476 other admin tests passed. |
| 2026-10-21 | `cd services/api && vitest run src/api/admin/tests/AdminSetUserAclsValidation.test.ts src/api/admin/tests/AdminApiKeyAuthentication.test.ts src/api/admin/tests/SecurityAccessControl.test.ts src/api/admin/tests/AdminEndpointsAuthorization.test.ts` (SIDRA-007, SIDRA-008) | **pass** | `Test Files 4 passed (4)`, `Tests 25 passed (25)` — includes 4 new ACL-authority cases and the banned-owner key case. |
| 2026-10-21 | `cd services/api && vitest run src/api/admin/tests/AdminApiKeyAuthentication.test.ts` | **pass** | `Test Files 1 passed (1)`, `Tests 10 passed (10)` |
| 2026-10-21 | `cargo test -p sidra_admin --lib` (Phase 4) | **pass** | `test result: ok. 140 passed; 0 failed; 0 ignored` — includes the 4 new CSRF cases (missing token, foreign token, GET exemption, token bound to one user). |
| 2026-10-21 | `cd services/api && vitest run src/api/admin/tests/AdminRouteAclCoverage.test.ts` (permanent ACL coverage) | **pass** | `Test Files 1 passed (1)`, `Tests 3 passed (3)`. Enumerates the mounted route table (119 `/admin/**` route+method pairs), asserts every one returns 401 unauthenticated and 403 with `MISSING_PERMISSIONS`/`MISSING_ACL` for a signed-in non-admin, and fails if the collected surface drops below 100 routes. |
| 2026-10-21 | `cd services/api && vitest run src/api/admin/tests` (after the ACL coverage test and InstanceConfigBilling corrections) | **pass** | `Test Files 69 passed (69)`, `Tests 482 passed (482)` |
| 2026-10-21 | `cd services/api && vitest run src/api/admin/tests/InstanceConfigBilling.test.ts` | **pass** | `Test Files 1 passed (1)`, `Tests 15 passed (15)` — stale expectations corrected against the intended self-hosted `mirror` default, no assertion weakened |
| 2026-10-21 | `cd services/api && vitest run src/api/voice/tests src/api/infrastructure/tests` (Phase 2) | **pass** | `Test Files 19 passed (19)`, `Tests 128 passed (128)` — includes 15 webhook-ceiling tests and 12 P2P-grant tests |
| 2026-10-21 | `cd services/api && vitest run src/api/attachment/AttachmentController.test.ts` (SIDRA-009) | **pass** | `Test Files 1 passed (1)`, `Tests 4 passed (4)`. Reproduction confirmed: removing the authorization loop makes the outsider case return `200` instead of `403`/`404` |
| 2026-10-21 | `cd services/api && vitest run src/api/attachment/AttachmentController.test.ts src/api/admin/tests/AdminRouteAclCoverage.test.ts` (combined re-check) | **pass** | `Test Files 2 passed (2)`, `Tests 7 passed (7)` |
| 2026-10-21 | `cd packages/config && vitest run src/__tests__/DeployEnvCoverage.test.ts src/__tests__/HelmChartParity.test.ts` (SIDRA-010 regression test) | **pass** | `Test Files 2 passed (2)`, `Tests 11 passed (11)` — `DeployEnvCoverage` grew from 8 to 9 tests |
| 2026-10-21 | `cd packages/config && tsc --noEmit` | **pass** | exit `0`, no diagnostics; `--listFiles` confirms the edited test file is in the program |
| 2026-10-21 | `cd packages/config && vitest run` (whole package, after the SIDRA-010 edit) | **pass** | `Test Files 9 passed (9)`, `Tests 279 passed (279)` |

## Typechecks

| Date | Command | Result | Evidence |
|---|---|---|---|
| 2026-10-21 | `cd services/api && tsc --noEmit` | **pass** | exit `0`, no diagnostics |
| 2026-10-21 | `cd services/api && tsc --noEmit` (after SIDRA-005) | **pass** | exit `0`, no diagnostics |
| 2026-10-21 | `cd services/api && tsc --noEmit` (after SIDRA-006) | **pass** | exit `0`, no diagnostics |
| 2026-10-21 | `cd services/api && tsc --noEmit` (after Phase 4, the Phase 2 controls and SIDRA-009) | **pass** | exit `0`, no diagnostics |
| 2026-10-21 | `cd apps/web && tsc --noEmit` | **fail (pre-existing)** | exit `1`, one diagnostic: `src/features/app/components/setup/SelfHostedSetupWizardGate.tsx(177,10): error TS6133: 'numberToHexColor' is declared but its value is never read.` That file is untouched by this work and no changed file produced a diagnostic. |

## Phase 6 checks

| Date | Check | Result | Evidence |
|---|---|---|---|
| 2026-10-21 | Secret-pattern grep over `deploy/**`, `.github/**` (private-key blocks, `AKIA…`, `ghp_…`, `sk_live_…`) | **pass (limited)** | No stored secrets. One match is `deploy/helm/sidra/templates/_helpers.tpl:153`, a Helm `genPrivateKey "ecdsa"` template rendered at deploy time, not a secret. |
| 2026-10-21 | `grep -c "^USER "` on every service/app Dockerfile | **pass** | 13/13 Dockerfiles define a `USER` instruction (non-root runtime). |
| 2026-10-21 | Helm security-context review (`_helpers.tpl`, `_workload.tpl`, per-service templates) | **pass with gaps** | `sidra.podSecurityContext` (runAsNonRoot, RuntimeDefault seccomp) and `sidra.containerSecurityContext` (no privilege escalation, `drop: ALL`) are included by `_workload.tpl` for every app container; the edge adds `readOnlyRootFilesystem`. Application workloads do not set `readOnlyRootFilesystem` (RS-11), and base images float on tags (RS-13). |
| 2026-10-21 | Helm secret resolution review (`sidra.resolveSecrets`) | **pass** | Generates 64-char `randAlphaNum`, reuses the existing release secret through `lookup`, `fail`s when `secrets.generate=false` and a value is empty, and requires the VAPID pair together. |
| 2026-10-21 | NetworkPolicy review (`templates/networkpolicy.yaml`) | **pass with gap** | Ingress is default-deny per release and opt-in; the edge opens only 8080 (plus 80/443 for a load balancer). Egress is unrestricted (RS-12). |
| 2026-10-21 | `cp deploy/self-hosting/.env.example /tmp/x.env && docker compose --env-file /tmp/x.env -f deploy/self-hosting/docker-compose.yml config \| grep -c CHANGE_ME` — **before** the SIDRA-010 fix | **fail (vulnerability confirmed)** | exit `0`, `244` occurrences; `SIDRA_ADMIN_SECRET_KEY_BASE: CHANGE_ME`, `SIDRA_GATEWAY_RPC_AUTH_TOKEN: CHANGE_ME`, `SIDRA_POSTGRES_PASSWORD: CHANGE_ME`. |
| 2026-10-21 | Same command **after** the fix | **pass** | `grep -c` → `0`; `docker compose config` exits `1` with `required variable SIDRA_ADMIN_OAUTH_CLIENT_SECRET is missing a value: set … in .env` (one line per unset required variable). |
| 2026-10-21 | The new `DeployEnvCoverage` assertion replayed against the pre-fix example | **fail as intended** | Reports 15 unsafe names (`LIVEKIT_API_SECRET`, `MEILI_MASTER_KEY`, `POSTGRES_PASSWORD`, `SIDRA_ADMIN_*`, `SIDRA_VAPID_*`, …), so the test genuinely catches the regression. |
| 2026-10-21 | `pnpm audit --prod --json` | **ran, findings triaged** | 0 critical / 8 high / 7 moderate / 1 low across 1,145 production dependencies. `hono` `serveStatic` is unreachable (no `serveStatic` call in API/web/hono packages); `sharp` (librsvg) is reachable through SVG asset processing; remaining advisories are `apps/docs` build-only. Full table in `SECURITY-FINDINGS.md` §Phase 6. |
| 2026-10-21 | CI review: action pinning, `permissions`, `pull_request_target`, `run:` interpolation, remote-shell downloads | **pass** | 0 `@vN` action references (all 40-char SHAs; only local workflow reuse), explicit `permissions:` in every workflow with `{}` where no token is needed, `pull_request_target` only in `labeller`/`lock-closed-conversations` (neither checks out PR code), PR title passed via `env:` rather than inline, no `curl \| sh`. |

## Not run

These were not executed in this session and must not be treated as green:

- Full API test suite (`pnpm --filter <api> test`), gateway Erlang tests.
- Biome/lint: `biome check` flags every tracked file in this checkout because the working tree is CRLF while `biome.json` sets `lineEnding: "lf"`. An untouched file (`src/api/admin/tests/AdminApiKeyLifecycle.test.ts`) fails identically, so lint output is not usable as a pass/fail signal here.
- Root `pnpm typecheck`, `pnpm lint`, `pnpm openapi:validate`, `pnpm test`.
- Live SFU integration tests (no LiveKit instance available; see MASTER-PLAN Phase 2).
- `cargo audit`, Erlang advisory scans and container-image scanning (tooling absent here).
- Any dependency upgrade for the triaged advisories (no manifest or lockfile change was made).
- Live Helm rendering (`helm template` is not installed; the chart was reviewed statically) and a live Kubernetes deployment.
- Erlang gateway tests: no `erl`/`rebar3` in this environment.

## Baseline failures observed

- `apps/web` typecheck: `SelfHostedSetupWizardGate.tsx:177` unused `numberToHexColor`. Present before this work; outside the documented findings, left untouched.
- `services/api/src/api/admin/tests/InstanceConfigBilling.test.ts` (resolved 2026-10-21): 3 tests in the self-hosted block were written against a pre-existing `everyone` default and failed because `createStoredInstancePolicySchema()` correctly defaults self-hosted instances to `mirror`. They were corrected to the intended policy — opt into `everyone` explicitly before asserting billing is rejected, expect the default `mirror` after a failed transition, and mock the pre-write policy re-read with `everyone` so the guard is actually exercised. No assertion was weakened; the file now passes 15/15.
