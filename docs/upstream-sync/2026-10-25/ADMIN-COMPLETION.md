# SIDRA Admin Completion Checkpoint

Updated: 2026-10-25

## Active scope

The user narrowed the original 977-commit request to **complete Admin only**. The source ledger contains 40 commits touching `fluxer_admin/`; the active work also includes API, schema, ACL/audit, and storage dependencies required for real Admin functionality. Keep the Rust Axum/Maud/HTMX application, SIDRA branding, and existing tests. No commits, merges, pushes, or deployments.

The 977-row `COMMIT-MATRIX.csv` is still the authoritative SHA ledger. Current direct Admin statuses: **15 Adapted, 6 Equivalent, 5 Skipped (test-removal/refactor commits and one unrelated user-settings change), 8 Partially adapted, 6 Pending audit**. Ledger recovery surfaced `bfe081e48d88` (sign-up settings page and link labels), which was not previously in the status list and remains unaudited.

## Completed and verified Admin batches

| Batch | Source / implementation | Verification |
|---|---|---|
| Browse users and total | `35f64200ae18`; `apps/admin/src/routes/users.rs`, `apps/admin/src/templates/pages/users_list.rs` | Included in full Rust Admin suite. |
| Lifetime gift codes | `6d6e8e6ae874`; Rust Admin, API schema/controller, generated OpenAPI | Focused API suite passed 19 tests; Rust Admin suite passed. |
| Field-level validation feedback | `c80c0d809b5f`; API client, flash middleware, HTMX scripts, billing/config forms | Full Rust Admin suite and embedded JS syntax check passed. |
| Nullable Gateway stats and URL bound | `3f1562a403da`; API schema/service, Rust Admin, OpenAPI/docs | Focused API tests and Rust rendering test passed. |
| Password reset link controls | `e2b820f7f4ac`, `58079fe1a9ed`; API token behavior plus Rust Admin | API reset tests and 5 Rust Admin tests passed. |
| Explore Admin copy | `b1213714e175`; routes, page, search-index labels, sidebar | Focused router test passed; full Admin suite passed. |
| Immediate account deletion | `d6cbe5f9bf82` plus the relevant slices of `0829b15d8356` and `a9257b566f62`; API schema/service and Rust moderation workflow | Rust Admin suite passed (223 total); API integration test passed 3/3. Requires self-hosted config, typed `DELETE`, API-side hosted rejection, audit metadata, and worker enqueue; no immediate deletion email is sent. |
| Inactivity deletion threshold | `28a3e573db7b`, `147fcf686eab`; API schema, CAS-backed instance config storage, Rust self-hosted settings, worker eligibility | API config and deletion suites passed (13 tests); Rust Admin suite passed (230 total). |
| Admin security and save conflict handling | `c01911b06ab7`, `50c4a8c20180`; CSP image origins are derived from validated configured URLs, and stale instance-config writes return a reload message | Included in the 230-test full Rust suite, including focused CSP and stale-write feedback unit coverage. |
| Messaging policy, announcements, and SSO role sync | `0cb318e7d4d6`, `bb0394ecad8e`; friend-request policy is stored separately from direct-message policy; scheduled notices are persisted and published through discovery; SSO group claims map to community roles with atomic reconciliation and audit. | Admin config/SSO/repository API suites: 118 passed, 16 skipped; the corrected leave/rejoin SSO regression passed focused (1 passed, 31 skipped). Full Rust Admin suite passed 236 tests. Guild-visit settings remain. |
| Custom CSS in SIDRA identity settings | `b1bb105a4ad3`; Rust Admin editor, UTF-16 size validation, API persistence, discovery and runtime propagation. | Rust full suite passed 238 tests; Admin config/repository API suites passed 88 tests with 16 skipped; both OpenAPI targets validated. |
| Self-hosted premium and account sign-in state | `f0af1af755b9`; API reports claimed/password state and self-hosted admins can assign premium tier | API sign-in-state suite passed; Rust account display and trait controls are present. |
| SIDRA Admin title/favicon | `1e7a385e42a3` | Equivalent: login, OAuth callback, layout, sidebar, and configured favicon already use SIDRA branding. |
| Upstream Admin test removals | `a3d1875db033` | Skipped intentionally; retained the six existing Rust integration suites. |

Latest full Admin verification: `cargo test -p sidra_admin --locked --quiet` passed **238 tests** (159 unit, 79 integration/acceptance). `git diff --check` is being refreshed after the current documentation update.

## Remaining Admin feature batches

| Batch | Relevant direct Admin commits | Current finding |
|---|---|---|
| Instance config, signup, accounts, SSO, and branding | `0cb318e7d4d6`, `bb0394ecad8e`, `b1bb105a4ad3` | Partial overall. Friend-request policy, scheduled notices, custom CSS storage/editor/public discovery, SSO group-to-community-role mapping/login-time synchronization, registration URLs, account inactivity threshold, Bluesky validation, and SIDRA branding are present. Admin guild-visit settings remain. |
| User profile and moderation | `ee4b5f494f19`, `ad4a8d935a77` | Still partial: profile badge rendering uses SIDRA's `/app-badges` catalog. API-provided profile badge definitions/account verification display and payment-dispute flag descriptions require follow-up; do not import Fluxer asset names. |
| Operator Pass administration | `41b4dd74d43d`, `0b6ad698099f`, `0013dd750abd`, `76997921f9e1`, `c01911b06ab7` | Not implemented. Operator Pass has no local product service, storage, checkout, moderation API, or audit contract. The Admin UI depends on the source-range API, worker, schema, and storage changes; adding pages alone would not work. |
| Payment-dispute review | `ac504dbf52d8`, `c01911b06ab7` | Not implemented. Stripe webhook handling exists, but no persisted review queue, decision API, ACL/audit path, or Admin page exists locally. |
| Admin dark scheme, neutral avatars, API client and helpers | `b1c0288f0606`, `e8af1ed5c825`, `17892fd3e1cc`, `92421bb6dd5d`, `48ed7723616a`, `4b5f5649a657`, `c2c5b3dfcdfb`, `1cdefb1a02d4`, `6468458daf31` | Audit behavior and SIDRA equivalence. Preserve tests that source commits remove; do not import Fluxer logos or badge assets. |
| Admin build and generated OpenAPI | `e4fe4cae2a29`, `f8a9c5cb44a6`, `1f47f8502f0a`, `0a7286b4a301` | Audit build behavior against current Docker/build scripts; regenerate Admin OpenAPI after applicable API/schema work. |
| Admin sign-up settings page | `bfe081e48d88` | Not yet audited. The source commit adds a dedicated sign-up settings page, link labels, and registration URL actions (661 lines across four Admin files). Compare it with the existing Rust Admin registration settings before implementing; do not add a duplicate page. |

These are work-group summaries, not a replacement for the exact commit-by-commit status in `COMMIT-MATRIX.csv`. Update matrix rows as each dependency-cohesive batch is audited and verified. Admin remains incomplete while six `Pending audit` rows and eight partial rows remain.

## Immediate account deletion batch

Adapted the self-hosted immediate deletion workflow. The moderation form renders the option only when `SIDRA_SELF_HOSTED` is enabled and requires an explicit checkbox plus the exact word `DELETE`. The Rust route rejects missing confirmation and hosted use before calling the API. The API schema accepts an optional `immediate` flag; the service rejects it on hosted instances, records a zero-day deletion schedule with an audit marker, skips the scheduled-deletion email, propagates the user update, and queues `userProcessPendingDeletion`.

### Verification

| Command | Result |
|---|---|
| `cargo test -p sidra_admin --locked` | Passed; 223 tests (147 unit, 76 integration/acceptance), including self-hosted UI visibility, no API write without the typed confirmation, and the request body for a confirmed deletion. |
| `pnpm --filter sidra_api test -- src/api/admin/tests/AdminImmediateDeletion.test.ts` | Passed; 3/3 API tests for self-hosted immediate deletion/no notice, hosted rejection, and the existing 14-day minimum when `immediate` is omitted. |
| `pnpm --filter @sidra/openapi generate --target admin` | Passed; OpenAPI validation passed (111 paths, 142 operations, 292 schemas). |

The schema and API upstream commits also include unrelated account-creation/sign-in-link and email-template refactors. Only the deletion-related portions were required by the selected Admin commit; their remaining hunks are still unaudited.

## Important handoff notes

- The local Admin is Rust; do not create a React Admin.
- Do not replace `Sidra`/`SIDRA` names, brand assets, colors, or `/app-badges` paths with Fluxer equivalents.
- Upstream direct Admin rows intentionally delete several tests. Keep local tests and add coverage for changed behavior.
- The API package has known missing local dependency links (`hono`, `@messageformat/core`, `@types/node`) affecting some package tests/typechecks; see `PROGRESS.md` for exact commands and outcomes.
- Preserve the existing user-owned `.gitignore` change and all uncommitted work in this checkout.
- Start the next pass with custom CSS storage/editor/public rendering or SSO login-time role synchronization, then address Operator Pass and disputes as end-to-end features. The instance-notice batch is complete; only its web-client presentation remains. Keep this file, `PROGRESS.md`, `PLAN.md`, `FINAL-REPORT.md`, and the matrix synchronized.
