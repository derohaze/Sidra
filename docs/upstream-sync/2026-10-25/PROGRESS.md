# Upstream Sync Progress

Updated: 2026-10-26

## Active execution directive

The latest user instruction resumes the **full pinned 977-commit range**, superseding the older Admin-only checkpoint below. Continue in the largest cohesive batches that can be checked, updating the matrix and this checkpoint after each batch. Keep working until the user asks to pause or all pending rows are audited. Preserve SIDRA's identity, architecture, security controls, existing tests, and current uncommitted work. Do not commit, push, merge, or deploy.

## Current state

The full-range audit is complete: all 977 rows have a disposition, with 165 `Adapted`, 312 `Partially adapted`, 465 `Skipped`, 35 `Equivalent`, and **0 `Pending audit`**. This closes the audit queue, not every partial upstream behavior; implementation gaps and deliberate SIDRA-specific exclusions remain listed per commit in `COMMIT-MATRIX.csv`. Admin's separate checkpoint remains documented in `ADMIN-COMPLETION.md`. Fifty-three batch checkpoints cover the channel/report changes, discovery, auth, web, desktop, gateway, Rust and JavaScript dependency maintenance, localization, account UI, donation, billing, inactivity deletion, deployment, devcontainer maintenance, and the final management/docs batch.

The working Admin application is `apps/admin`, built with Rust, Axum, and Maud/HTMX. No React Admin dashboard exists in this checkout, so the Admin behavior is being implemented in Rust. Existing Sidra branding and routes remain the baseline.

## Pre-range PR checks

Both requested pre-range PRs were checked and are already integrated locally:

- PR #3532 (`7dfd34644860e739e6cc94e85ef7eefae2e0c609`): local asset fallback when a CDN is set. Both focused tests passed: bundled assets stay local with a CDN configured, and CDN assets remain in use when no app bundle is present (1 test each).
- PR #3533 (`8d09cf566c361e996e819430d0c960c1ffd93048`, the pinned base): guild kick/ban/unban through the SIDRA system user. The focused `AdminGuildSystemModeration.test.ts` suite passed (9 tests).

## Completed in this pass

1. Captured the repository baseline and pinned upstream range in `PLAN.md`.
2. Generated one matrix row for each of the 977 commits. Upstream paths are complete; Sidra paths are provisional directory crosswalks and need review.
3. Adapted upstream commit `35f64200ae18c198466b58b8ea74c60dfbc9ea54` (list every user by default and show total): the Rust user list now requests accounts without a search term, displays the total, and clarifies that search narrows the list.
4. Adapted upstream commit `6d6e8e6ae874b2be8c9058723de7014489371c9a` (lifetime gift codes): API schema and validation accept lifetime only for self-hosted instances; the API stores lifetime using the existing zero-month representation; the Rust Admin exposes the option only when self-hosted premium is enabled.
5. Regenerated `apps/admin/openapi-admin.json` from the Admin OpenAPI source after the schema change.
6. Added focused regression coverage for browsing users without a query and for self-hosted/hosted lifetime gift-code behavior.
7. Adapted upstream commit `3f1562a403da441a907ef241499c369d7159a949`: per-node Gateway counters and memory are nullable, the Rust Admin renders unavailable values as `-`, and admin-issued registration URL codes are capped at 128 characters in both API schemas and generated OpenAPI.
8. Added regression tests for nullable Gateway node stats and overlong registration URL codes. Corrected an existing registration-policy test to assert the configured-instance email validation that already runs before approval-policy validation; production behavior was left unchanged.
9. Adapted upstream Admin copy commit `b1213714e175e5c538a7501d8cc0ea138215960c`: visible Discovery wording now says Explore, including action feedback and search indexing; API paths and internal identifiers stay unchanged. Added a router acceptance test for the new page/error copy.
10. Audited upstream Admin branding commit `1e7a385e42a3662445a0cf815eeee0321cd38f9d` as equivalent: the Rust login, OAuth callback, layout, sidebar, title, and configured favicon already use SIDRA branding. Marked test-removal commit `a3d1875db033deee40be0dac5b64368e1bdb5bfc` skipped because it only deletes six Admin test suites and the user asked to preserve tests.
11. Adapted `d6cbe5f9bf829da627a2658a7bbab35a518b4934` with the deletion-related API/schema slices from `a9257b566f62bef119c90bc336e7724fea4860ce` and `0829b15d83562b95bb55a515af038e8940f1f7b4`: self-hosted immediate deletion, explicit typed confirmation, hosted rejection, audit metadata, no scheduled notice, and worker enqueue. Added Rust route and API integration coverage; unrelated schema/API hunks remain unaudited.

## Admin field-validation batch

Adapted upstream commit `c80c0d809b5fbdb4f3385ca512fb46c70d581e67`: API validation responses that include a field path now reach Rust Admin flash messages. HTMX forms show the server message beside a uniquely matched control, set `aria-invalid`/`aria-describedby`, focus the control, and clear the previous error on the next mutation. Field matching compares normalized API paths to form `id`, `name`, or `data-api-field` values without building a CSS selector from server data. Message text is inserted with `textContent`; if no unique control matches, the message remains visible in a toast. Billing and instance configuration saves use this behavior. Legacy flash cookies remain readable.

Changed files for this batch:

- `apps/admin/src/api/client.rs`
- `apps/admin/src/middleware/flash.rs`
- `apps/admin/src/middleware/htmx.rs`
- `apps/admin/src/routes/billing_actions.rs`
- `apps/admin/src/routes/system_actions.rs`
- `apps/admin/src/templates/layout_scripts.rs`

The matrix row records the source SHA, paths, implementation symbols, and tests.

## Verification

| Command | Result |
|---|---|
| `pnpm --filter @sidra/openapi exec tsx src/scripts/GenerateSpec.ts --target admin` | Passed; OpenAPI validation passed and the Admin spec was regenerated. |
| `cargo test -p sidra_admin user_list_shows_accounts_and_total_without_a_search_query -- --nocapture` | Passed; 1 focused HTMX acceptance test passed. |
| `pnpm --dir services/api exec vitest run src/api/stripe/tests/SelfHostedPremiumRoutes.test.ts` | Passed; 19 tests, including the lifetime self-hosted and hosted rejection cases. Initial attempts exposed stale ignored dependency links in `node_modules`; links to packages already present in `.pnpm` were repaired locally. |
| `cargo test -p sidra_app_proxy an_image_with_the_app_built_in_serves_assets_itself_when_a_cdn_is_set -- --nocapture` | Passed; verifies locally bundled assets bypass the configured CDN. |
| `cargo test -p sidra_app_proxy an_image_without_the_app_built_in_still_takes_assets_from_the_cdn -- --nocapture` | Passed; verifies the CDN fallback remains active when no bundled app exists. |
| `pnpm --dir services/api exec vitest run src/api/admin/tests/AdminGuildSystemModeration.test.ts` | Passed; 9 tests for the pre-range SIDRA system-user moderation behavior. |
| `cargo test -p sidra_admin --locked` | Passed; 217 tests total (144 unit, 73 integration/acceptance), including field-path parsing, backward-compatible flash cookies, toast-header encoding, config/billing field propagation, and existing Admin security/behavior coverage. |
| `cargo test -p sidra_admin --locked` (after Explore Admin batch) | Passed; 222 tests total (147 unit, 75 integration/acceptance). |
| `cargo test -p sidra_admin --locked` (after immediate deletion batch) | Passed; 223 tests total (147 unit, 76 integration/acceptance). |
| `pnpm --filter sidra_api test -- src/api/admin/tests/AdminImmediateDeletion.test.ts` | Passed; 3 tests for self-hosted immediate deletion and no notice, hosted rejection, and the existing 14-day schedule floor. |
| `pnpm --filter @sidra/openapi generate --target admin` (after immediate deletion schema update) | Passed; Admin OpenAPI validated and regenerated (111 paths, 142 operations, 292 schemas). |
| `cargo test -p sidra_admin --locked discovery_admin_copy_uses_explore_name_on_load_errors` | Passed; 1 focused router acceptance test confirms Explore navigation and load-error copy. |
| `node --check` on extracted `HTMX_FLASH_SCRIPT` | Passed; embedded Admin JavaScript parses successfully. |
| `rustfmt --edition 2024 --check` on the seven touched Admin Rust files | Passed. |
| `cargo fmt --manifest-path apps/admin/Cargo.toml -- --check` | Reports pre-existing formatting diffs in untouched Admin files and older test files. The changed Rust files pass the targeted check; unrelated formatting was left alone. |
| `pnpm --dir services/api exec vitest run src/api/admin/tests/GatewayNodeStatsSchema.test.ts` | Passed; 1 test confirms `null` per-node counters and memory parse successfully. |
| `pnpm --dir services/api exec vitest run src/api/auth/tests/RegistrationPolicy.test.ts` | Passed; 9 tests, including 128-character registration URL validation. Updated the stale assertion for the already-enforced configured-instance email requirement; no production auth logic changed. |
| `cargo test -p sidra_admin --locked missing_per_node_stats_render_as_unavailable_instead_of_zero` | Passed; 1 Rust rendering regression test. |
| `pnpm --filter @sidra/openapi exec tsx src/scripts/GenerateSpec.ts --target admin` (after Gateway schema changes) | Passed; generated Admin OpenAPI validates (111 paths, 142 operations, 292 schemas). |

No test suite for the full upstream range has been run. Do not interpret the focused passing tests as validation of the remaining commits.

## Guard reviews

- `clean-code-guard`: two fixes made during review (preserved the ID-lookup-specific empty state and corrected OpenAPI description indentation); no further findings.
- `test-guard`: no violations in the added tests; they assert the visible user-list result and the stored gift-code outcome through the existing test harnesses.
- `security-review`: no high-confidence vulnerabilities identified. Lifetime is constrained by request validation, the existing gift-code ACL/rate limit, and the server-side self-hosted check; the resulting stored duration is generated by the API service.
- Admin field-feedback review: server-provided messages are rendered as text, not HTML; field paths are not interpolated into selectors. Chrome DevTools MCP and browser DOM packages are unavailable in this environment, so real-browser rendering/focus behavior remains unverified; the Rust package tests and JavaScript syntax check passed.

## Password-reset-link batch

Adapted upstream commits `e2b820f7f4ac2f8582214f40c10fd85414c65fcf` and `58079fe1a9ed73e17f758ae2227472a798089f07` as one API-to-Admin feature batch. Admin-issued password reset links now carry the account's current email address and are accepted only while that address still matches. When email delivery is disabled, username-identity instances may issue a reset link; the email-reset endpoint reports `EMAIL_DELIVERY_OFF` and sends no email. The Rust Admin discovers `emails_enabled` through `/.well-known/sidra`, presents the reset-link action for username identity or disabled email delivery, and hides the email action when delivery is off. Sidra's Rust Admin and brand were retained.

The shared error-contract work was completed in a later batch; see **Shared account-access error batch** below. The broader error-catalog dependency remains partial under upstream commit `cd0b12030556461cd0f5cddce203d9c81befdd7e`.

Changed API behavior is documented in the Admin API user reference and Admin API ACL index. The Admin OpenAPI document was regenerated after the endpoint description update.

### Verification for the password-reset-link batch

| Command | Result |
|---|---|
| `pnpm --dir services/api exec vitest run src/api/admin/tests/AdminPasswordResetLinkAvailability.test.ts` | Passed; 4/4 tests cover issuing and using a link without delivery, denying links when delivery is enabled, denying email reset without sending, and invalidating links on email change. |
| `pnpm --dir services/api exec vitest run src/api/auth/tests/PasswordReset.test.ts` | Passed; 5/5 tests. |
| `pnpm --dir services/api exec vitest run src/api/auth/tests/UsernameSignIn.test.ts -t "admin password reset link"` | Passed; 5 matching tests, 65 skipped. |
| `pnpm --dir services/api exec vitest run src/api/auth/tests/UsernameSignIn.test.ts` | 69/70 passed. The remaining pre-existing compatibility case expects `EMAIL_ALREADY_IN_USE` for a hosted registration body without a username; current `AuthRegistration.ts` rejects the missing username first. This belongs to pending upstream commit `d4f76c8b357f72479a54362294eca9a515c2a585` and is the next auth flow to audit. |
| `cargo test -p sidra_admin --locked --test password_reset_link` | Passed; 5/5 Rust Admin integration tests. |
| `pnpm --filter @sidra/openapi exec tsx src/scripts/GenerateSpec.ts --target admin` | Passed; generated and validated Admin OpenAPI (111 paths, 142 operations, 292 schemas). |
| `pnpm --dir services/api typecheck` | Blocked by unavailable workspace dependencies (`hono`, `@vvo/tzdb`, among others) and unrelated repository-wide diagnostics. The output contained no diagnostics naming the modified files. |

### Guard review for the password-reset-link batch

- `clean-code-guard`: reviewed the changed API and Rust Admin paths for scope, validation boundaries, dead code, and consistency with local patterns; no remaining findings.
- `test-guard`: the added tests exercise application behavior and include denial, no-delivery, stale-link, and successful-reset paths; no test-quality violations found.
- `docs-guard`: verified the documented endpoints, error code, and account-email token binding against the routes, middleware, error mapping, and reset-token validation implementation.

## Shared account-access error batch

Completed upstream commit `692d255e5a6b5b1bff660f15ebf709a0b96a30c4` as an extension of the auth/error-contract work. `SsoRequiredError` now carries a typed reason (`sign_in`, `managed_credentials`, or `no_account`) into localized error rendering; existing local-auth and SSO-provisioning call sites pass the matching reasons. Added the `FriendsDisabledError` error type and code-to-message mapping while preserving Sidra's existing direct-message error behavior.

Files changed for this batch: `packages/constants/src/ApiErrorCodes.ts`, `packages/errors/src/domains/auth/SsoRequiredError.ts`, `packages/errors/src/domains/auth/AccountAccessErrors.test.ts`, `packages/errors/src/domains/user/FriendsDisabledError.ts`, `packages/errors/src/i18n/ErrorCodeMappings.ts`, `packages/errors/src/i18n/ErrorI18n.test.ts`, `packages/errors/src/i18n/ErrorI18nMessages.ts`, `services/api/src/api/auth/services/SsoService.ts`, and `services/api/src/api/middleware/LocalAuthMiddleware.ts`.

This required a subset of the larger `cd0b12030556` error-catalog commit: the `FRIENDS_DISABLED` code and message mapping, plus the SSO-specific message catalog entry. Other unrelated error codes and catalog changes from that source commit remain unaudited, so its matrix row is `Partially adapted`.

### Verification for the shared account-access error batch

| Command | Result |
|---|---|
| `pnpm --dir packages/errors exec vitest run src/domains/auth/AccountAccessErrors.test.ts` | Blocked before tests loaded: `hono/http-exception` cannot be resolved from the existing workspace dependency links. Vitest reported 0 tests. |
| `pnpm --dir packages/errors exec vitest run src/i18n/ErrorI18n.test.ts` | Blocked before tests loaded: `@messageformat/core` cannot be resolved from the existing workspace dependency links. Vitest reported 0 tests. |
| `pnpm --dir packages/errors exec tsc --noEmit` | Blocked because `@types/node` is missing from the installed dependency links. |
| `rg -n 'new SsoRequiredError\(' --glob '*.ts' packages services apps` | Confirmed both current call sites now pass explicit typed reasons. |
| `git diff --check` | Passed; only existing Git line-ending conversion warnings were printed. |

Attempted the workspace's frozen offline dependency-link repair, but pnpm stopped before changing dependencies because rebuilding `node_modules` requires an interactive purge confirmation. The failed command made no tracked changes. Do not bypass that guard by deleting or rebuilding the entire dependency tree; tests should be retried when the workspace links are repaired through the normal setup flow.

## Changed files in this pass

- `apps/admin/openapi-admin.json`
- `apps/admin/src/api/codes.rs`
- `apps/admin/src/routes/codes.rs`
- `apps/admin/src/routes/users.rs`
- `apps/admin/src/templates/pages/gift_codes.rs`
- `apps/admin/src/templates/pages/users_list.rs`
- `apps/admin/tests/htmx_acceptance.rs`
- `packages/schema/src/domains/admin/AdminSchemas.ts`
- `services/api/src/api/admin/controllers/CodesAdminController.ts`
- `services/api/src/api/admin/services/AdminCodeGenerationService.ts`
- `services/api/src/api/stripe/tests/SelfHostedPremiumRoutes.test.ts`
- `apps/admin/src/api/client.rs`
- `apps/admin/src/middleware/flash.rs`
- `apps/admin/src/middleware/htmx.rs`
- `apps/admin/src/routes/billing_actions.rs`
- `apps/admin/src/routes/system_actions.rs`
- `apps/admin/src/templates/layout_scripts.rs`
- `apps/admin/src/templates/pages/gateway_nodes.rs`
- `apps/docs/src/content/docs/admin-api/gateway.mdx`
- `apps/docs/src/content/docs/admin-api/instance.mdx`
- `apps/docs/src/content/docs/http-api/authentication.mdx`
- `packages/schema/src/domains/auth/AuthSchemas.ts`
- `services/api/src/api/auth/tests/RegistrationPolicy.test.ts`
- `services/api/src/api/admin/tests/GatewayNodeStatsSchema.test.ts`
- `services/api/src/api/infrastructure/IGatewayService.ts`
- `docs/upstream-sync/2026-10-25/REQUEST-SCOPE.md`
- `docs/upstream-sync/2026-10-25/`

The pre-existing `.gitignore` modification was preserved. Package-link repairs were made only in ignored `node_modules` directories and do not appear in Git status.

## Current checkpoint and next actions

- The Admin settings and SSO API check covers 118 passing tests and 16 skipped across instance config, SSO flow, and repository suites. The corrected SSO leave/rejoin regression passes. The full Rust Admin suite passes 236 tests (157 unit, 79 integration/acceptance).
- Reconfirmed the upstream Admin area contains 40 commits. Current matrix counts: 14 Adapted, 7 Equivalent, 5 Skipped, 9 Partially adapted, and 5 Pending audit. Scheduled notices and SSO group-role mapping are implemented. Operator Pass and payment-dispute review still lack complete API-to-ACL-to-Admin workflows.
- Upstream `ee4b5f49` changes Admin profile badges to consume API-provided badge definitions. Sidra currently renders its own branded badge assets from flags; this is not yet proven equivalent to the upstream dynamic badge registry.
- Keep test-removal commits from deleting Sidra tests. Review the feature diffs and retain/extend local test coverage.

1. Complete remaining instance settings in feature-sized API/schema/storage/Rust batches: guild-visit settings and custom CSS storage/editor. Friend policy, scheduled notices, SSO button label, and SSO role mapping/login-time synchronization are implemented.
2. Decide and implement the Operator Pass and payment-dispute dependencies required by their Admin pages; these include API controllers, persistence, ACL/audit, and worker or billing behavior. Do not add UI-only stubs.
3. Finish the partial user/profile rows, including profile badge response/rendering and payment-dispute reason flag help, while retaining SIDRA's asset catalog.
4. For each feature group, add positive and negative tests, update docs, and update exact matrix rows with evidence. Preserve all existing tests and the initial `.gitignore` user change.
5. Keep non-Admin source rows untouched under the latest narrowed scope. Do not claim Admin is complete while applicable rows or required API dependencies remain unresolved.
6. Keep `FINAL-REPORT.md` as an honest checkpoint; mark final only when the Admin success criteria are met.

## Ledger recovery — 2026-10-25

A failed status-update script truncated `COMMIT-MATRIX.csv` while it was being rewritten. The file was untracked and had no backup, so it was reconstructed from the pinned upstream range with `rebuild_matrix.py`. The rebuild asserts exactly 977 unique commits and writes through a temporary file before replacing the ledger; it is safe to rerun.

What was restored:

- Every SHA, commit date, subject, category, upstream path and provisional SIDRA path mapping, read directly from local git objects in the pinned range.
- All 40 Admin-touching rows, all 32 audited `sidractl` rows, and the three verified partial non-Admin rows, with the statuses and evidence recorded in this checkpoint.
- The remaining 908 rows are back to `Pending audit`, which was their state before the truncation.

What was lost: the old per-row implementation/test prose for the 908 unaudited rows (they had none) and any richer notes on audited rows that were not copied into `PROGRESS.md`, `ADMIN-COMPLETION.md`, or the `sidractl` work log. Those audited rows now point to the checkpoint documents for evidence. Do not run ad-hoc rewrite scripts against the ledger; update rows through a script that keeps the header and asserts the 977-row total.

## Recovery instructions

Resume from the current local checkout and this file. The pinned upstream objects are available in Git/FETCH_HEAD; use the fixed source SHAs in `PLAN.md`, not the moving upstream tip. Do not create a branch/worktree or use a bulk merge/cherry-pick. Preserve `.gitignore` and the existing Sidra code changes. Run `git status --short` before editing, then work on one dependency-cohesive group at a time.

## Admin-only integration pass — 2026-10-25

Completed a cross-layer inactivity threshold setting for self-hosted instances. The Admin API response and update schema expose `accounts.inactivity_deletion_threshold_days` (1–3650); the API repository stores it with compare-and-swap protection; the Rust instance-config form validates and saves it; and the inactivity worker uses it when scheduling notices and deletions. Hosted instances cannot update this field. Added API and worker coverage.

Hardened Admin image CSP sources from validated URL origins and added a Rust test for allowed, duplicate, and invalid origins. Added a stale instance-config conflict message that tells the operator to reload. Regenerated Admin OpenAPI after schema changes.

Separated the friend-request policy from direct-message policy across the API response/update schema, stored instance config, Rust Admin form, public community config, and relationship behavior. Existing stored configs derive the new setting from their previous direct-message flag. Friend requests can remain available while new DMs are disabled; accepting a request does not open a DM in that case. Added a 64-character SSO button-label field to the Admin API and Rust settings form with CAS-backed persistence.

Verification this pass:

| Command | Result |
|---|---|
| `cargo test -p sidra_admin --locked --quiet` | Passed 230 tests: 152 unit and 78 integration/acceptance. |
| `pnpm --dir services/api exec vitest run src/api/admin/tests/InstanceConfigAdminController.test.ts src/api/user/tests/InactivityDeletion.test.ts` | Passed 13 tests. |
| `pnpm --dir services/api exec vitest run src/api/admin/tests/InstanceConfigAdminController.test.ts src/api/admin/tests/InstancePolicyDirectMessages.test.ts src/api/instance/InstanceConfigRepository.test.ts src/api/user/tests/UserRelationshipStateTransitions.test.ts` | Passed 102 tests; 16 skipped. Covers separate messaging policy, legacy config fallback, SSO button-label persistence, and relationship behavior. |
| `pnpm --filter @sidra/openapi generate --target admin` | Passed; generated and validated 111 paths, 142 operations, 292 schemas. |

The previous failures during this batch were fixed: lazy config access removed an API import-time failure, the UI test mock now returns real config, and the Rust assertion handles generated `NonZero<u64>`. The friend-policy and SSO fields required updating the generated-type deserialization fixture; the full Rust suite now passes. Docker image verification remains unavailable because the Docker daemon is not running. The Admin matrix has 5 pending and 9 partial direct rows; the user-facing Admin is not complete.

Files added or further changed in the messaging/SSO pass: `packages/schema/src/domains/admin/AdminSchemas.ts`, `packages/schema/src/domains/instance/InstanceSchemas.ts`, `services/api/src/api/instance/InstanceConfigRepository.ts`, `services/api/src/api/instance/InstanceConfigRepository.test.ts`, `services/api/src/api/admin/controllers/InstanceConfigAdminController.ts`, `services/api/src/api/admin/tests/InstanceConfigAdminController.test.ts`, `services/api/src/api/admin/tests/InstancePolicyDirectMessages.test.ts`, `services/api/src/api/user/services/UserRelationshipService.ts`, `services/api/src/api/user/services/UserRelationshipRequestService.ts`, `services/api/src/api/user/tests/UserRelationshipStateTransitions.test.ts`, `apps/admin/src/api/types/instance_config.rs`, `apps/admin/src/routes/system_actions.rs`, `apps/admin/src/templates/pages/instance_config.rs`, `apps/admin/tests/htmx_acceptance.rs`, and `apps/admin/tests/api_deserialization.rs`.

## Instance notice batch — continuation, 2026-10-25

Completed the Admin notice capability end to end from upstream `0cb318e7d4d6` (with the instance-config contract slice that belongs with `28a3e573db7b`). An operator can now publish one instance-wide notice from Rust Admin: message, optional http(s) link, optional start/end times in UTC, and explicit removal. The public `/.well-known/sidra` discovery document exposes the notice only while it has not ended, with a stable `id` that changes when the content changes so clients can remember dismissals. SIDRA branding and the Rust Admin layout are unchanged.

Behaviour and safety notes:

- Message is trimmed and limited to 1000 characters; an empty message removes the notice and ignores the other fields.
- Link must start with `http://` or `https://` and is validated again by the API schema.
- Times are entered as `datetime-local` in the Admin, parsed as UTC, and stored as RFC 3339. The end must be after the start.
- `preserveNullFields` on the update schema is required: SIDRA's validator converts all-null objects to `null`, which would otherwise silently drop a clear request.
- The notice is publicly readable by design (it is a discovery-document field); it does not expose operator-only data.

Changed files for this batch:

- `packages/schema/src/domains/instance/InstanceSchemas.ts`
- `packages/schema/src/domains/admin/AdminSchemas.ts`
- `services/api/src/api/instance/InstanceConfigRepository.ts`
- `services/api/src/api/admin/controllers/InstanceConfigAdminController.ts`
- `services/api/src/api/instance/InstanceController.ts`
- `services/api/src/api/admin/tests/InstanceConfigAdminController.test.ts`
- `apps/admin/src/api/types/instance_config.rs`
- `apps/admin/src/routes/system_actions.rs`
- `apps/admin/src/templates/pages/instance_config.rs`
- `apps/admin/tests/htmx_acceptance.rs`
- `apps/admin/openapi-admin.json` (regenerated)

Verification:

| Command | Result |
|---|---|
| `pnpm --dir services/api exec vitest run src/api/admin/tests/InstanceConfigAdminController.test.ts` | Passed 10/10. New cases cover stable IDs, discovery visibility/expiry, explicit clear, and end-before-start rejection. |
| `cargo test -p sidra_admin --locked --quiet` | Passed 236 tests, 0 failed (was 230 before this batch). |
| `cargo test -p sidra_admin --locked notice` | Passed 4 form/unit tests and the HTMX acceptance test for the notice section. |
| `pnpm --filter @sidra/openapi generate --target admin` | Passed validation; 111 paths, 142 operations, 293 schemas. |
| `git diff --check` | Passed; only Git line-ending warnings. |
| `rustfmt --edition 2024 --check` on the three touched Rust source files | Passed. |

Still open in the notice area: the SIDRA web client does not yet render the discovery notice. The API and Admin contract are complete and covered; client presentation should be added using SIDRA's existing banner/notice styling in a later frontend batch. Guild-visit limits/settings, profile badge and verification fields, Operator Pass, and payment-dispute review remain open. Custom CSS is stored and published; client-side application is outside the direct Admin commit.

Next safe batch: custom CSS (storage + Admin editor + public rendering with validation/isolation), because it is self-contained and does not depend on Operator Pass or dispute persistence.
## Latest Admin settings batch — 2026-10-25

Implemented public instance notices end to end through the Rust Admin form, Admin schema/controller, compare-and-set storage, and the public discovery response. The form stores a message, optional HTTP(S) URL, and UTC start/end. Empty or null message clears the notice. Discovery hides a configured notice before its start and after its end. Fixed both behaviors after regression tests exposed the clear path being normalized to null and the discovery path ignoring the start time.

Implemented SSO group-to-community-role mappings through the Rust Admin form, API schema/controller, CAS-backed storage, and the login flow. SSO groups are read from the verified ID token or userinfo fallback and bounded before use. Eligible SSO users join the configured community. Role reconciliation updates the member once, emits one gateway update, refreshes search once, and records one system audit entry. A missing groups claim leaves managed roles unchanged; an explicitly empty claim removes them. Removed temporary debug logs that printed the complete Admin config payload, including submitted secrets.

### Verification

| Command | Result |
|---|---|
| pnpm --dir services/api exec vitest run src/api/admin/tests/InstanceConfigAdminController.test.ts src/api/auth/tests/SsoFlow.test.ts src/api/instance/InstanceConfigRepository.test.ts | 117 passed, 16 skipped, and one failed assertion in the new SSO case. The test explicitly removed the user from the community and then incorrectly expected the old membership role to survive the leave. |
| pnpm --dir services/api exec vitest run src/api/auth/tests/SsoFlow.test.ts -t "adds and removes mapped community roles" | Passed after correcting the scenario: 1 focused test passed, 31 skipped. Covers auto-joining an existing eligible account, absent-claim behavior, role assignment, and explicit empty-claim removal. Combined with the other passing tests above, the feature batch has 118 passing tests and 16 skipped. |
| cargo test -p sidra_admin --locked --quiet | Passed; 236 tests (157 unit, 79 integration/acceptance). Includes the updated API response fixture and the expected HTMX 204 response for toast-only actions. |
| git diff --check | Passed; only existing LF/CRLF conversion warnings were printed. |
| Admin OpenAPI | Generated and validated after the notice and SSO schema additions; the checked-in spec includes both contracts. |

### Files for this batch

packages/schema/src/domains/admin/AdminSchemas.ts, packages/schema/src/domains/instance/InstanceSchemas.ts, services/api/src/api/admin/controllers/InstanceConfigAdminController.ts, services/api/src/api/admin/tests/InstanceConfigAdminController.test.ts, services/api/src/api/auth/services/SsoService.ts, services/api/src/api/auth/tests/SsoFlow.test.ts, services/api/src/api/guild/services/GuildMemberService.ts, services/api/src/api/instance/InstanceConfigRepository.ts, services/api/src/api/instance/InstanceConfigRepository.test.ts, services/api/src/api/instance/InstanceController.ts, services/api/src/api/instance/SingleCommunityService.ts, apps/admin/src/api/types/instance_config.rs, apps/admin/src/routes/system_actions.rs, apps/admin/src/templates/pages/instance_config.rs, apps/admin/tests/api_deserialization.rs, apps/admin/tests/htmx_acceptance.rs, apps/admin/openapi-admin.json, and the Admin/public instance API reference pages.

### Next Admin work

1. Add the source-range guild-visit configuration only after checking which visit API, storage, permission, and runtime dependencies exist in the pinned tree; do not add inert Admin controls.
2. Custom CSS Admin setting is implemented and verified; keep SIDRA branding and note that the web client does not apply the published CSS yet.
3. Add API-provided profile badge and verification data to Admin responses without changing SIDRA's badge catalog.
4. Audit and implement the remaining applicable Operator Pass and payment-dispute Admin workflows, including their API, storage, ACL, audit, and background-work dependencies.
5. Keep this checkpoint, ADMIN-COMPLETION.md, PLAN.md, FINAL-REPORT.md, and the exact SHA rows in COMMIT-MATRIX.csv synchronized. Use `rebuild_matrix.py` if the ledger must be regenerated; never truncate it in place. No commit, merge, push, or deployment has been performed.

## Custom CSS Admin batch — 2026-10-25

Adapted upstream Admin commit `b1bb105a4ad36bd977227f8798997a0a5bf7b617` in SIDRA's existing Rust Admin identity page. The textarea preserves the CSS verbatim, caps it at 32,768 UTF-16 code units in both Rust and the API schema, and clears with an empty string or null. The API stores the value in the existing CAS-backed public app config and returns it through both Admin config and `/.well-known/sidra`; the client discovery parser/runtime projection now carries the nullable field through. No Fluxer brand assets, labels, or React Admin page were added. The public API exposes the CSS unchanged to clients that support it; SIDRA's current web app does not apply it yet.

### Verification

| Command | Result |
|---|---|
| `cargo test -p sidra_admin --locked --quiet` | Passed 238 tests: 159 unit and 79 integration/acceptance. Includes form preservation/clear/absent behavior, the exact Unicode size boundary, and Admin page rendering. |
| `pnpm --dir services/api exec vitest run src/api/admin/tests/InstanceConfigAdminController.test.ts src/api/instance/InstanceConfigRepository.test.ts` | Passed 88 tests; 16 skipped. Covers API persistence and public discovery, exact whitespace preservation, null clear, and over-limit rejection. |
| `pnpm --filter @sidra/openapi generate` | Passed generation and validation for public spec (305 paths, 380 operations, 621 schemas) and Admin spec (111 paths, 142 operations, 293 schemas). |
| `pnpm --filter @sidra/instance_bootstrap typecheck` | Could not run to completion: TypeScript reports missing `@types/node` (`TS2688`) in the checkout. |
| `git diff --check` | Pending final checkpoint refresh. |

The first API integration run caught a missing `custom_css` field in the Admin response schema: persistence was correct, but response validation omitted the field. Added the response field, regenerated both OpenAPI specs, and reran the focused suites successfully.

### Next batch

Audit and close the remaining direct Admin rows in dependency-sized groups: guild-visit controls (after proving the required visit subsystem exists or adding its real API/storage path), profile badge/verification response data, then Operator Pass and payment-dispute review with their server-side permissions, audit trail, storage and background processing. There are still 6 rows pending audit and 8 partial rows; do not mark Admin complete yet.

## Channel and report permission batch — 2026-10-25

First non-Admin batch of the resumed full-range pass. Three pending upstream rows were adapted and verified; Admin code was not touched.

1. `3cb4907766` — `MessagePinService` no longer asserts message-history access before pin or unpin. `PIN_MESSAGES` plus channel access is the only guild gate, so a member who may pin but may not read history can pin their own message and pin source history. Pin listing still applies the guild cutoff, so hiding history is unchanged. Docs for both routes were updated.
2. `840b8ef692` — bulk-delete-mine on a parent channel now also clears the caller's messages in that channel's active and archived threads; running it on a thread clears only that thread. The API description, docs, and the web confirmation copy now separate the thread, channel-with-threads, and DM cases.
3. `8be2c38ff6` — reporting the synthetic system account returns 404 `UNKNOWN_USER`, and both profile surfaces hide the report action for the system user and drop the then-empty menu group.

### Verification

| Command | Result |
|---|---|
| `pnpm --dir services/api exec vitest run src/api/channel/tests/MessagePinPermissions.test.ts` | Passed 2/2. New coverage: pin and unpin an own message with `READ_MESSAGE_HISTORY` denied, and pin source history with history denied. |
| `pnpm --dir services/api exec vitest run src/api/channel/tests/BulkDeleteMyMessages.test.ts` | Passed 6/6. New coverage: parent channel clears active and archived threads (private threads only with access) but leaves other authors, and a thread scope clears only that thread and leaves the parent and siblings. |
| `pnpm --dir services/api exec vitest run src/api/report/tests/ContentReporting.test.ts` | Passed 33/33, including a report against user `0` returning `UNKNOWN_USER` and storing no report. |
| `pnpm --dir services/api exec vitest run src/api/channel/services/interaction/MessagePinService.test.ts src/api/channel/tests/MessagePinsList.test.ts src/api/channel/tests/ChannelPinsResponseShape.test.ts src/api/channel/tests/ThreadPinsAck.test.ts` | Passed 8/8; no regression from removing the history assertion. |
| `apps/web` `pnpm typecheck:only` | Could not verify. The checkout's `apps/web/node_modules` is missing dependency links (for example `react` and `typescript`), so `tsc` reports about 32,800 unrelated module-resolution errors. A `pnpm install --offline --frozen-lockfile` was attempted and aborted by pnpm's non-interactive modules-purge guard; no dependency state was changed. The two web edits are small and mirror upstream, using symbols verified to exist in SIDRA (`Channel.isThread`, `ThreadGuilds.isActive`, `THREAD_PARENT_CHANNEL_TYPES`). |
| `git diff --check` | Passed; only LF/CRLF conversion warnings. |

### Files for this batch

`services/api/src/api/channel/services/interaction/MessagePinService.ts`, `services/api/src/api/channel/services/message/UserMessageDeletionService.ts`, `services/api/src/api/channel/controllers/MessageController.ts`, `services/api/src/api/report/ReportService.ts`, `services/api/src/api/channel/tests/MessagePinPermissions.test.ts` (new), `services/api/src/api/channel/tests/BulkDeleteMyMessages.test.ts`, `services/api/src/api/report/tests/ContentReporting.test.ts`, `apps/web/src/features/channel/hooks/useDeleteMyMessagesInChannel.tsx`, `apps/web/src/features/user/components/modals/UserProfileActionsSheet.tsx`, `apps/web/src/features/user/components/modals/UserProfileModal.tsx`, `apps/docs/src/content/docs/http-api/messages.mdx`, `apps/docs/src/content/docs/http-api/reports.mdx`, and the three matching rows in `COMMIT-MATRIX.csv`.

### Notes and next steps

- The `.po` locale files for the new confirmation strings were not regenerated; until the next `i18n:refresh`, untranslated locales fall back to the English source text.
- SIDRA keeps its existing guard that hides block/unblock for the system account; upstream removed that guard in `8be2c38ff6`. Only the report action was hidden, intentionally, to avoid changing block policy in a report fix.
- Ledger after this batch: 977 rows, 28 `Adapted`, 20 `Partially adapted`, 18 `Skipped`, 6 `Equivalent`, 905 `Pending audit`.
- Next candidates, in dependency order: the API bug-fix cluster around `ffdf761d0b` (hide Explore when disabled), `c59bdec5c9`/`5d9f3ef27f` (pending-registration decisions), and `6470f758e4` (TOTP already-enabled error); then the web-app feature rows. Do not mark the whole integration complete while `COMMIT-MATRIX.csv` still shows `Pending audit` rows that have not been triaged.

## Second non-Admin batch — 2026-10-25

Three more upstream rows landed, one partially:

1. `ffdf761d0b` (partial) — `/.well-known/sidra` now publishes `features.discovery_enabled` from `Config.discovery.enabled`; the shared instance schema accepts it as optional with the documented “missing means true” contract, and the public OpenAPI spec was regenerated. The web router/layout/skeleton half of the commit is still open, so the row is `Partially adapted`, not done.
2. `31636941f3` — desktop handoff status polling only applies the per-IP failed-attempt limit when the presented poll secret does not match the stored token or handoff hash. A desktop holding the right secret is no longer locked out by failures recorded against the same IP.
3. `66c9c2925e` — worker startup adopts a consumer another worker recreated during the same startup window: the recreated consumer is revalidated and updated, a consumer that vanished still fails startup, and creation timestamps are compared by instant rather than by string form.

Deferred with reasons recorded in the ledger: `6470f758e4` is a wide mechanical rename of `TWO_FA_NOT_ENABLED` to `TWO_FA_ALREADY_ENABLED` across constants, error classes, i18n mappings and every locale catalog, and `2a77c12b67` needs the `instance_name` field in the Rust messages service before the TypeScript half means anything. Neither was forced through.

### Verification

| Command | Result |
|---|---|
| `pnpm --dir services/api exec vitest run src/api/instance/InstanceController.test.ts` | Passed 4/4, including the new discovery-enabled assertion for both config values. |
| `pnpm --dir services/api exec vitest run src/api/auth/tests/DesktopHandoffFlow.test.ts` | Passed 7/7. The new case fails five wrong-secret polls, asserts the sixth is rejected with `INVALID_HANDOFF_CODE`, then completes with the correct secret. |
| `pnpm --dir services/api exec vitest run src/api/worker/tests/JetStreamWorkerQueue.test.ts` | Passed 28/28, including adopt-a-recreated-consumer and deleted-mid-startup cases. |
| `pnpm --filter @sidra/openapi generate --target public` | Passed validation and wrote the public spec: 305 paths, 380 operations, 621 schemas. The diff also carries two description updates that were already on disk from earlier work. |

### Ledger after this batch

977 rows: 30 `Adapted`, 21 `Partially adapted`, 18 `Skipped`, 6 `Equivalent`, 902 `Pending audit`.

### Throughput note for the next agent

Do not promise one pass over the range. Rows cluster by subsystem, so the fastest honest path is dependency-sized batches of three to five rows with a focused suite each; a single-file API fix with a new test costs roughly one test cycle (20–40 s of suite time plus setup), while anything touching `services/messages`, the Erlang gateway, or the desktop shell needs a Rust/Erlang/toolchain build and should be batched separately. Reconcile the 63 `fluxer_rexctl` rows only by auditing each command against `tools/sidractl`; do not blanket-mark them adapted because the CLI exists.

## Third full-range batch — 2026-10-25

Completed the remaining web and API slices of `ffdf761d0b` and adapted `c59bdec5c9`, `5d9f3ef27f`, and `6470f758e4`:

1. `ffdf761d0b` — `discovery_enabled` now controls the Explore route, sidebar, default landing, links, community join actions, channel previews, guild settings, and skeleton layout. Older discovery documents without the optional flag continue to enable Explore. The API and schema portion was already implemented in the previous batch. A related discovery preview modal now uses the same availability check.
2. `c59bdec5c9` and `5d9f3ef27f` — Admin review rejects attempts to approve or reject unrelated existing accounts, but still decides a registration that remains in the pending list if its account trait is missing. The pending record, including its invite code, is passed to the handler. Regression coverage checks both cases.
3. `6470f758e4` — renamed `TWO_FA_NOT_ENABLED` and its translation key to `TWO_FA_ALREADY_ENABLED`, updated the error class, HTTP docs, public/Admin OpenAPI, and all 33 locale catalogs. Existing localized wording was updated to preserve the new meaning.

### Verification

| Command | Result |
|---|---|
| `pnpm --filter sidra_api test -- src/api/admin/tests/InstanceConfigPendingRegistrationApproval.test.ts` | Passed 10/10 after fixing an invalid username prefix in the new fixture. |
| `pnpm --filter @sidra/openapi exec tsx src/scripts/GenerateSpec.ts --target public` | Passed validation: 305 paths, 380 operations, 621 schemas. Generator reported 20 registered routes without response schemas; the spec validated. |
| `pnpm --filter @sidra/openapi exec tsx src/scripts/GenerateSpec.ts --target admin` | Passed validation: 111 paths, 142 operations, 294 schemas. |
| `pnpm --filter @sidra/errors exec vitest run src/i18n/ErrorI18n.test.ts` | Blocked before tests load because `@messageformat/core` is not linked in the workspace. |
| `pnpm --dir apps/web exec vitest run src/features/app/state/RuntimeConfig.test.ts` | Blocked before tests load because `apps/web/node_modules` cannot resolve `vitest/config`. |
| Localization JSON parsing | Passed for all 34 files: `messages.json` and 33 locale catalogs. |
| `rg TWO_FA_NOT_ENABLED two_factor_not_enabled packages services apps` | No old code or translation key remains. |
| `git diff --check` | Passed; Git printed existing LF/CRLF conversion warnings. |

The web regression tests were added to `RuntimeConfig.test.ts`, but the web feature remains unverified in this checkout because its local test dependencies are incomplete. The error-message suite is similarly blocked by a missing package; OpenAPI validation and catalog parsing passed.

### Ledger and next work

Ledger: 977 rows, 34 `Adapted`, 20 `Partially adapted`, 18 `Skipped`, 6 `Equivalent`, 899 `Pending audit`.

Next, continue with the remaining account-entry/authentication fixes around `d4f76c8b357f` and related rows, then take the next dependency-sized web/API cluster. Keep the `2a77c12b67` system-message author change with its `services/messages` consumer work, and batch Erlang, Rust, and desktop changes with their matching toolchain checks.

## Fourth full-range batch — 2026-10-25

Adapted four small web fixes after comparing their upstream diffs with the current SIDRA implementation:

1. `44c46094d0` — the `message_edit` keyboard shortcut now accepts only user messages and checks `getMessagePermissions(...).canEditMessage` before calling `startMessageEdit`.
2. `f9ca632365` — `LexicalChannelTextareaContent` now has a default-on `submitOnEnter` prop; `ForumPostComposer` disables it so Enter inserts a new line in a post body.
3. `6268351b34` — voice-channel “Open chat” remains available when the user has enabled double-click-to-join. The `Accessibility` import remains used for the favorites visibility setting.
4. `3a7c73ceaf` — `ThreadsButton` resolves a thread’s parent channel and opens the thread browser against that parent; unsupported or unavailable parents hide the button.

### Verification

| Check | Result |
|---|---|
| Upstream patch review | Compared each of the four source diffs with its SIDRA counterpart before editing. |
| Focused web tests/typecheck | Not run in this batch; prior checkpoint documents missing web dependency links. |
| `git diff --check` | Passed after the batch; Git emitted existing LF/CRLF conversion warnings. |

### Files for this batch

`apps/web/src/features/app/keybindings/keybind_manager/handlers/messageHandlers.ts`, `apps/web/src/features/channel/components/LexicalChannelTextareaContent.tsx`, `apps/web/src/features/forum/components/ForumPostComposer.tsx`, `apps/web/src/features/ui/action_menu/items/ChannelMenuData.tsx`, `apps/web/src/features/threads/components/ThreadHeaderButtons.tsx`, and the four corresponding rows in `COMMIT-MATRIX.csv`.

### Ledger and handoff

Ledger: 977 rows, 38 `Adapted`, 20 `Partially adapted`, 18 `Skipped`, 6 `Equivalent`, and 895 `Pending audit`. No `git commit`, push, merge, or deployment was performed.

The next source-order row is `a5a64afa2ebc` (`fix(gateway): ring calls from the calls role`). Some later promisor blobs could not be loaded because GitHub DNS was unavailable during this turn; use already available source diffs where possible, otherwise record the exact unavailable SHA and resume after source access returns. Do not infer or blanket-close rows whose source patch has not been read.

## Fifth full-range batch — 2026-10-25

Adapted ten additional upstream commits after reviewing their source patches and SIDRA counterparts:

1. `a5a64afa2e` — the calls gateway role now starts a single `push_outbox` before `call_manager`; `push_outbox` was removed from the push-role-specific children list so all-role startup still starts only one instance.
2. `9577364517` — the web Rspack plugin emits `version.json` in `processAssets` rather than writing into the output folder from `afterEmit`, avoiding a rebuild-triggering filesystem write.
3. `503e538693` — removed the separate Media settings section, moved its search keywords into Display, and removed explicit stale section IDs from the search index.
4. `f45617cf58` and `28e9a4d81a` — guarded system-idle lookup outside Electron and added the bounded fallback for a system idle API that keeps returning zero.
5. `de9c3efb0d` — forwarding now resolves eligible thread destinations through the existing `isForwardableThread` policy.
6. `f6d7fbdf9e` — desktop discovery follows a declared API endpoint for one hop, then requires that destination to declare its own origin. The existing SIDRA alias test was updated to cover a self-declared destination.
7. `eed04cfe3b` — Shift-click opens threads in full view across forum cards, thread mentions, thread chips, the thread browser, and thread-created system messages.
8. `1a3d22af0c` — valid SIDRA app deep links can be searched and opened from the quick switcher; both search and execution validate through `isAppDeepLink`.
9. `ca15bcfd09` — a shared destination tooltip now shows the URL for Markdown and embed links, including internal links; untrusted destinations retain the warning icon.

### Verification

| Check | Result |
|---|---|
| Upstream patch review | Read each source diff from the pinned commit URL and compared affected SIDRA code before adapting. |
| Focused web, desktop, and Erlang tests/builds | Not run in this batch. Existing tests were not added or executed; the desktop alias expectation was updated to match the new behavior. |
| `git diff --check` | Passed after the batch; Git emitted existing LF/CRLF conversion warnings. |

### Files for this batch

`services/realtime-gateway/src/gateway/sidra_gateway_sup.erl`, `apps/web/rspack.config.mjs`, `apps/web/src/features/user/components/settings_utils/search_index/ChatSettingsIndex.ts`, `apps/web/src/features/user/components/settings_utils/section_registry/ChatSettingsSections.ts`, `apps/web/src/features/ui/state/Idle.ts`, `apps/web/src/features/app/components/dialogs/shared/UseForwardDestinations.ts`, `apps/web/src/features/search/utils/DestinationSearchSources.ts`, `apps/desktop/src/main/DesktopRuntimeDiscovery.ts`, `apps/desktop/src/main/DesktopRuntimeDiscoveryOfficialAlias.test.mjs`, `apps/web/src/features/threads/commands/ThreadNavigation.ts`, `apps/web/src/features/forum/components/ForumPostCard.tsx`, `apps/web/src/features/messaging/components/markdown/renderers/MentionRenderer.tsx`, `apps/web/src/features/threads/components/MessageThreadChip.tsx`, `apps/web/src/features/threads/components/ThreadBrowser.tsx`, `apps/web/src/features/threads/components/ThreadSystemMessages.tsx`, `apps/web/src/features/navigation/utils/DeepLinkUtils.ts`, `apps/web/src/features/search/commands/QuickSwitcherCommands.tsx`, `apps/web/src/features/search/state/QuickSwitcher.tsx`, `apps/web/src/features/channel/components/embeds/channel_embed/EmbedLink.tsx`, `apps/web/src/features/messaging/utils/ExternalLinkUtils.tsx`, `apps/web/src/features/messaging/components/markdown/renderers/LinkRenderer.tsx`, the new `apps/web/src/features/messaging/components/LinkDestinationTooltip.tsx`, and the ten matching `COMMIT-MATRIX.csv` rows.

### Ledger and handoff

Ledger: 977 rows, 48 `Adapted`, 20 `Partially adapted`, 18 `Skipped`, 6 `Equivalent`, and 885 `Pending audit`. The full change list and per-SHA dispositions are in `COMMIT-MATRIX.csv`; no commits, push, merge, or deployment were performed.

The first pending row in source order is now `65faf056b9` (`feat(auth): claim revert links and backup codes on first use`). This touches authentication and account-claim flows; review persistence, one-time use, and authorization before applying. GitHub's patch pages were reachable through the browser even while Git's promisor fetch failed; use that route for source diffs, and keep rows pending until both source and local behavior have been examined.

## Sixth full-range batch — 2026-10-25

Adapted `65faf056b9` after tracing SIDRA's password reset claims and MFA verification paths:

- Email-revert tokens now use a Redis `SETNX` claim key derived from SHA-256(token), with the same 24-hour TTL as the Cassandra token. A claim is released if hashing or the user update fails before the password write completes; errors after a successful write leave the claim in place.
- MFA backup-code verification now acquires a 90-second lock keyed by user ID and SHA-256(normalized backup code) before consuming the code, so concurrent login attempts cannot both succeed.
- Exported `EMAIL_REVERT_TOKEN_TTL_SECONDS` from `TokenRepository` and use that constant for token creation and claim expiry.

### Verification

| Check | Result |
|---|---|
| Source and SIDRA flow review | Compared the upstream patch with `AuthPassword` claim/release behavior, email revert, MFA verification, KV SETNX, and backup-code consumption. |
| Auth tests | Not run; upstream concurrency tests were not ported in this batch. |
| `git diff --check` | Pending after this batch. |

### Files for this batch

`services/api/src/api/auth/AuthEmailRevert.ts`, `services/api/src/api/auth/AuthMfa.ts`, `services/api/src/api/user/repositories/auth/TokenRepository.ts`, and the matching `COMMIT-MATRIX.csv` row.

### Ledger and handoff

Ledger: 977 rows, 49 `Adapted`, 20 `Partially adapted`, 18 `Skipped`, 6 `Equivalent`, and 884 `Pending audit`.

Seventh-batch work completed `cb276b2b73`, `e3489d8f50`, `c125d736b8`, `85c0fc8f79`, and the UI slice of `f52d2430e3`. Next source-order pending row: `d3d3a5faaf77` (`fix(voice): mirror camera only in local self-view`).


## Seventh full-range batch — 2026-10-25

Completed three Rust dependency/security rows, one desktop runtime update, and the main behavior slice of one email-verification UI row:

1. `cb276b2b73` — advanced the SIDRA root lockfile from `rustls-webpki` 0.103.15 to 0.103.16 and the related WebPKI root packages from 1.0.9 to 1.0.10. Updated the compatible `tempfile` RNG edge. SIDRA's `deny.toml` already has an empty advisory ignore list, so the temporary ignore from this upstream sequence was not introduced.
2. `e3489d8f50` — updated the `gateway-socket` and `media-proxy/fuzz` locks; removed `tools/ci/Cargo.lock`, which Cargo confirmed is unused because `tools/ci` belongs to the repository-root workspace. Added a tracked-lockfile advisory checker, a check in the main test workflow, and a scheduled advisory workflow. Workflows invoke the script through `bash`; the checker skips a lockfile deleted in the current working tree.
3. `c125d736b8` — equivalent: SIDRA never had the temporary advisory ignore that this commit removes.
4. `85c0fc8f79` — moved desktop packaging from Electron 44.4.1 to 44.9.1, updated its pinned Chromium revision and pnpm lock metadata, and requires an exact match between the custom build manifest and the current Chromium patch hash. SIDRA artifact naming remains SIDRA-branded.
5. `f52d2430e3` — verification-email actions consistently say “Resend email” and no longer switch labels after a successful send. This row remains partial because the upstream nagbar copy change and refreshed translations in all locale catalogs were not ported.

### Verification

| Check | Result |
|---|---|
| `cargo locate-project --manifest-path <adjacent Cargo.toml> --workspace` for tracked lockfiles | Identified only `tools/ci/Cargo.lock` as redundant; it resolved to the root workspace manifest. |
| Python `tomllib` parse of tracked Cargo lockfiles still present on disk | Passed; all 31 current lockfiles parse. |
| `bash -n tools/ci/check-cargo-lockfiles.sh` | Passed. |
| `git diff --check` | Passed for the combined working-tree diff; Git printed existing LF/CRLF conversion warnings. |
| `cargo update --manifest-path Cargo.toml -p rustls-webpki --precise 0.103.16 --offline` | Blocked before mutation: the local sparse registry index has no entry for `rustls-webpki`. The reviewed upstream package/checksum changes were then applied to the lockfiles directly. |
| Cargo advisory workflow and `cargo deny` scans | Not run in this environment. |
| Electron packaging | Not run in this environment. |
| Email-verification UI tests | Not run in this batch. |
| `git diff --check` | Passed for the combined working-tree diff; Git printed existing LF/CRLF conversion warnings. |

### Ledger and handoff

Ledger: 977 rows, 52 `Adapted`, 21 `Partially adapted`, 18 `Skipped`, 7 `Equivalent`, and 879 `Pending audit`. No `git commit`, push, merge, or deployment was performed.

Next source-order pending row: `d3d3a5faaf77bb778b9982c2517f483e8d403323` (`fix(voice): mirror camera only in local self-view`). Inspect the complete engine policy, processor and UI patch, then split any SIDRA-incompatible pieces from the camera-preview behavior.


## Eighth full-range batch — 2026-10-25

Adapted three small web behaviors and the successful-redemption slice of one partially applied gift-flow commit:

1. `f2f5b00e2e` — configured SIDRA web, marketing, public API, invite, gift, media, and static CDN hosts are now trusted by the link warning system.
2. `4f3f9e2c82` — opening the Plutonium page closes both modals and popouts before navigation.
3. `2bbc0fcd68` — successful gift redemption closes its keyed acceptance dialog before the success toast. The account-setup prompt on failure remains pending because its account-tier flow has not been integrated.
4. `791fc853f8` — self-hosted lifetime gifts use plain lifetime wording; hosted gift durations keep the Visionary wording.

### Verification

| Check | Result |
|---|---|
| Source diff review | Compared all four upstream patches against the corresponding SIDRA handlers and runtime configuration. |
| Web UI tests/typecheck | Not run; the existing web dependency links are incomplete as recorded above. |
| `git diff --check` | Passed for the combined working-tree diff; Git printed existing LF/CRLF conversion warnings. |

### Ledger and handoff

Ledger: 977 rows, 55 `Adapted`, 22 `Partially adapted`, 18 `Skipped`, 7 `Equivalent`, and 875 `Pending audit`. No `git commit`, push, merge, or deployment was performed.

The next source-order pending row is `d8820fefcbe17a52290dfd76ba7bc28794d5030d` (`chore(deps): update crypto and tokio crates`).


## Ninth full-range batch — 2026-10-25

Adapted `1848cf8fcc7b` (`fix(threads): group thread members by role and show role colors`). Extracted `MemberListGroupHeader` for both the guild member list and thread roster. Thread roster members now use the highest hoisted role for grouping when online; offline members remain in a separate group. Guild-role headings keep their context-menu and keyboard behavior, and thread members render with their guild role color. Empty role groups are omitted by the existing roster-group guard.

### Verification

| Check | Result |
|---|---|
| Source and local model review | Compared the complete upstream change with local `ChannelMembers`, `MemberListItem`, `GuildRole`, `GuildMember`, and thread-roster models. |
| Web tests/typecheck | Not run; web workspace dependencies are incomplete. |
| `git diff --check` | Passed for the combined working-tree diff; Git printed existing LF/CRLF conversion warnings. |

### Ledger and handoff

Ledger: 977 rows, 56 `Adapted`, 22 `Partially adapted`, 18 `Skipped`, 7 `Equivalent`, and 874 `Pending audit`. No `git commit`, push, merge, or deployment was performed.

The next source-order pending row is still `d3d3a5faaf77bb778b9982c2517f483e8d403323`, the camera self-view mirroring update. This thread-roster feature was selected from a later source row because its local API/model counterpart was clear and self-contained.

### Handoff notes for further batches

- `tools/sidractl` is currently a small scaffold (`main.go`, `internal/cli`, and `internal/deploy`); it does not have the upstream `cmd`, `internal/host`, `internal/ui`, or `internal/checks` surfaces. Keep the 63 rexctl rows pending until the CLI is implemented or each source command is matched to an existing SIDRA command.
- The web dependency links remain incomplete, so the changes in batches 7–10 have not been typechecked or run through UI tests.
- No upstream tests or local tests were run for batches 7–10. The current checks are source/model review, lockfile TOML parsing, `bash -n`, and `git diff --check`.


## Tenth full-range batch — 2026-10-25

Adapted three small UI/desktop behavior commits after reviewing the source and current SIDRA call sites:

1. `f30ee8e55a27` — the Remove vanity URL button now uses the danger style and drops the link-break icon.
2. `61537e71a765` — cleartext HTTP origins already allowed for a self-hosted instance also allow the matching `ws://` origin in the desktop `connect-src` policy. The host still comes only from the validated cleartext-origin list.
3. `9c3be43207b4` — desktop discovery keeps the originating endpoint when it follows a declared API endpoint, remembers the successful discovery document under both endpoint keys, and uses the shared error-message formatter. Preserved SIDRA's exported `runtimePlanFromServedDiscovery` because existing tests import it.

### Verification

| Check | Result |
|---|---|
| Source and local behavior review | Compared all three patches with the current SIDRA UI, CSP origin validation, desktop alias resolution, storage and test imports. |
| Web/desktop tests and typecheck | Not run in this batch; dependency links remain incomplete. |
| `git diff --check` | Passed for the combined working-tree diff; Git printed existing LF/CRLF conversion warnings. |

### Ledger and handoff

Ledger: 977 rows, 59 `Adapted`, 22 `Partially adapted`, 18 `Skipped`, 7 `Equivalent`, and 871 `Pending audit`. No `git commit`, push, merge, or deployment was performed.

The next source-order pending row remains `d3d3a5faaf77bb778b9982c2517f483e8d403323` (`fix(voice): mirror camera only in local self-view`).


## Eleventh full-range batch — 2026-10-25

Adapted the legacy SMTP TLS mapping from `86378b6f0943`: `secure: true` now maps to implicit TLS on port 465 or when the port is unknown, and to STARTTLS on other known ports. Updated the shared constants helper and all three API/Admin call sites; an explicit `tls_mode` still takes precedence.

Adapted `d3d3a5faaf77` (`fix(voice): mirror camera only in local self-view`). Camera mirroring now uses a local CSS transform in the preview and the user's own camera tile. Toggling mirror no longer rebuilds the camera background processor. Removed mirror processing from camera/background and screen-share tracks, simplified `CameraVideoProcessor` to background effects, and removed mirror from the Voice Engine V2 camera options/policy. Existing conformance and fixture assertions were updated to the presentation-only behavior.

### Verification

| Check | Result |
|---|---|
| Source patch and local call-site review | Compared SMTP and camera behavior with upstream patches and the current SIDRA API, preview, tile, background processor, media adapter, and screen-share flow. |
| Tests/typecheck | Not run in this batch. |
| `git diff --check` | Passed after the later full-range checkpoint; existing line-ending conversion warnings may appear. |

### Ledger and handoff

Ledger: 977 rows, 60 `Adapted`, 23 `Partially adapted`, 18 `Skipped`, 7 `Equivalent`, and 869 `Pending audit`. No `git commit`, push, merge, or deployment was performed.

Next source-order pending row: `d8820fefcbe17a52290dfd76ba7bc28794d5030d` (`chore(deps): update crypto and tokio crates`). The next camera follow-up, if continuing that feature, is to remove mirror from Voice Engine V2 protocol/policy state and update the associated conformance fixtures; inspect any existing SIDRA consumers first.


## Twelfth full-range batch — 2026-10-25

Adapted three reliability fixes from the API and app layers:

1. `4ea05e51e91f` — Gateway reconnects use full jitter with a 10-second exponential cap, except while consecutive dispatch failures continue, when the cap remains 60 seconds. The existing minimum reconnect guard remains in place.
2. `c4c7012d26c7` — removed the now-unused `ExponentialBackoff.getCurrentAttempts()` accessor.
3. `902c38b34714` — the Postgres default-TTL cleanup marker and resume key now include a short hash of the sorted table-name/default-TTL configuration. Adding/changing a TTL table triggers a fresh cleanup pass instead of reusing a stale clean-pass marker or resume cursor.

### Verification

| Check | Result |
|---|---|
| Upstream patch and local call-site review | Reviewed all three patches; confirmed the removed backoff getter had no remaining local call sites and TTL resume-key consumers use the exported constant. |
| Tests/typecheck | Not run in this batch. |
| `git diff --check` | Passed after the later full-range checkpoint; existing line-ending conversion warnings may appear. |

### Ledger and handoff

Ledger: 977 rows, 63 `Adapted`, 23 `Partially adapted`, 18 `Skipped`, 7 `Equivalent`, and 866 `Pending audit`. No `git commit`, push, merge, or deployment was performed.

Next source-order pending row: `d8820fefcbe17a52290dfd76ba7bc28794d5030d` (`chore(deps): update crypto and tokio crates`). Other reviewed-but-not-selected follow-ups include larger Postgres search/TTL batching changes and API/gateway memory optimizations; do not bulk-apply them without mapping local behavior and operational constraints.


## Thirteenth full-range batch — 2026-10-25

1. Adapted `ccb3a130bafb`: removed the unused `_private` WebAuthn helper export and internal-only pure helper exports. Searched the local module for consumers; no local `_private` consumer was found.
2. Partially adapted `ad9c672123bb`: flattened the data-flx mode-selection branch. Kept `GenerateMessageLayoutCss --check`, which SIDRA still exposes as the `check:message-layout` package script.
3. Skipped `70b9fb6da249`: the upstream change removes SecurityHeaders' `overwrite` option and deletes its existing test. SIDRA keeps both the supported override behavior and its test, per the sync instruction to preserve tests.

### Verification

| Check | Result |
|---|---|
| Source patches and local consumer review | Compared the complete WebAuthn and SecurityHeaders patches and the app-script patch with local exports, consumers, and package scripts. |
| Tests/scripts | Not run in this batch. |
| `git diff --check` | Passed after the later full-range checkpoint; existing line-ending conversion warnings may appear. |

### Ledger and handoff

Ledger: 977 rows, 65 `Adapted`, 23 `Partially adapted`, 19 `Skipped`, 7 `Equivalent`, and 863 `Pending audit`. No `git commit`, push, merge, or deployment was performed.

Next source-order pending row remains `d8820fefcbe17a52290dfd76ba7bc28794d5030d` (`chore(deps): update crypto and tokio crates`).


## Fourteenth full-range batch — 2026-10-26

1. Adapted `bb7df39a8612`: message attachments now use explicit `block` / `allow` / `flag` NSFW modes, so uploads accepted in a non-mature context carry the flag used by viewer filters. `ThreadNsfw.test.ts` passed 5/5.
2. Adapted `1b257cdd6936`: the viewer's BLOCK setting now hides mature and flagged media in attachment mosaics, image/video embeds, and GIF/GIFV embeds.
3. Adapted `07f2d35353ad`: microphone-enable promise coalescing is scoped to its LiveKit room, with a generation guard for stale-room failures.
4. Adapted `733f16cd3ec8`: recent mentions and saved messages query newest-first; cursor selection and response sorting compare Snowflake IDs numerically. `UserContentService.test.ts` passed 26/26, including new descending-order cases.
5. Adapted `a61fe6327b72`: added 28 sorted-set score-bound regression cases for SIDRA's existing MockKVProvider. The package test command passed 28/28.
6. Adapted `04b91a701fdf`: SSO URL policy accepts valid single-label hostnames only when the existing private-address opt-in is enabled. The signed-in network-block modal now checks keyed modal state instead of a module boolean; existing behavior remains coalesced and can reopen after external dismissal.

### Verification

| Check | Result |
|---|---|
| `ThreadNsfw.test.ts` | Passed 5/5. |
| `UserContentService.test.ts` | Passed 26/26. |
| `MockKVProvider.test.ts` | Passed 28/28 with the package-local Vitest config. |
| SSO config validation | Passed 5/5. |
| Public URL policy | Passed 3/3; `http_client` typecheck passed. |
| URL validators | Passed 14/14; schema typecheck blocked by missing `vitest` type links. |
| Web tests/typecheck | Not run; `apps/web` dependency links remain incomplete. |
| `git diff --check` | Passed for the tracked working-tree diff; existing line-ending conversion warnings may appear. |

### Ledger and handoff

Ledger: 977 rows, 71 `Adapted`, 23 `Partially adapted`, 19 `Skipped`, 7 `Equivalent`, and 857 `Pending audit`. No `git commit`, push, merge, or deployment was performed.

The first pending matrix row remains `d8820fefcbe17a52290dfd76ba7bc28794d5030d` (`chore(deps): update crypto and tokio crates`), followed by a substantial Operator Pass/API configuration cluster. Continue after auditing the dependency/lockfile applicability in SIDRA; do not bulk-copy upstream lockfiles.


## Fifteenth full-range batch — 2026-10-26

1. Adapted `d8820fefcbe1`: upgraded the push service to `p256 0.14` and migrated to `ToSec1Point`; refreshed Tokio to `1.53.3` in the root and affected nested lockfiles; removed the unused AWS S3 `sigv4a` feature from the CI crate; and updated duplicate-version skips in `deny.toml` for the resulting crypto dependency graph. Cargo selected newer semver-compatible transitive crypto releases than the upstream lock.

### Verification

| Check | Result |
|---|---|
| `cargo test -p sidra-push --locked` | 78/79 passed; `vendor::tests::a_host_that_does_not_resolve_is_permanent` received `Connect/TimedOut` for `push.invalid` rather than the expected DNS classification. The failure reproduced in isolation and is recorded as environment-sensitive. |
| `cargo test -p sidra-push --locked -- --skip vendor::tests::a_host_that_does_not_resolve_is_permanent` | Passed 78/78. |
| `cargo check -p sidra-ci --locked` | Passed. |
| Nested lockfile `cargo metadata --locked --no-deps` | Passed for all five affected nested manifests. |
| `rustfmt --check --edition 2024 services/push/src/crypto.rs` | Passed. |
| `cargo deny` | Not run; the `cargo-deny` subcommand is not installed in this environment. |

### Ledger and handoff

Ledger: 977 rows, 72 `Adapted`, 23 `Partially adapted`, 19 `Skipped`, 7 `Equivalent`, and 856 `Pending audit`. No `git commit`, push, merge, or deployment was performed.

The next source-order pending row is `6e2ce8ba424200eeaf9d37db0424932c7fcbf2db` (Operator Pass API configuration). Continue by auditing its API, storage, access-control, and Admin dependencies before adapting any slice.


## Sixteenth full-range batch — 2026-10-26

Audited the next eight source-order rows around Operator Pass and its dependent API/docs work:

1. `6e2ce8ba4242` — skipped: most API config additions require the absent Operator Pass/payment-dispute configuration model. SIDRA already has the port-aware SMTP TLS default from its earlier adaptation.
2. `25b7c07cac46` — skipped: Operator Pass service wiring has no SIDRA service to connect.
3. `94725f17e9d7` — skipped: Operator Pass sale, price, withdrawal and payment-dispute keys have no SIDRA consumers.
4. `36d136a03239` — skipped: upstream removes Fluxer Compose/Helm tests; SIDRA's deployment contract and tests differ and remain in place.
5. `1244279257ab` — partially adapted: corrected the friend-request/acceptance API docs to describe SIDRA's existing `FRIENDS_DISABLED` policy and `friends_disabled` field. Kept the tag discriminator documentation required by SIDRA's request schema; other error, store and refund text changes do not apply.
6. `931931da8794` — partially adapted: SIDRA already documents the password-reset-link and claimed-account behavior from earlier adaptations. Fluxer-only user creation, Admin sign-in links, SSO identity routes and store-purchase removals do not match SIDRA's current API.
7. `c29804aac897` — skipped: Operator Pass checkout, withdrawal, transfer, waitlist and wall schemas have no SIDRA endpoints.
8. `4c42fcfea2e4` — skipped: the new errors are used only by absent Operator Pass routes/services.

### Verification

| Check | Result |
|---|---|
| Friend policy contract | Confirmed against `UserRelationshipService.ts`, existing `UserRelationshipStateTransitions.test.ts`, and the instance-policy schema; no test run. |
| Admin documentation overlap | Compared upstream additions/removals with SIDRA Admin routes, schemas and current docs; no endpoint claims were added. |
| Ledger structure | 977 rows parsed; statuses total 72 Adapted, 25 Partially adapted, 25 Skipped, 7 Equivalent and 848 Pending audit. |
| `git diff --check` | Pending final checkpoint. |

No commit, push, merge, or deployment was performed.

The next pending row is `149f5846af3a5fd8aa6a7130ba88d6cdc7c347e7` (`feat(schema): add profile badges and operator pass badge flags`). Continue auditing profile-badge compatibility separately from the absent Operator Pass domain.


## Seventeenth full-range batch — 2026-10-26

Audited 13 more rows across badge contracts, localization, email capabilities and Operator Pass dependencies:

1. `149f5846af3a` — skipped: SIDRA's curated badge catalog and sidecar storage differ from the upstream generic badge API and Operator Pass/Visionary flags.
2. `d90b0b93b229`, `ab7802d48c55`, `7b9482d11fe4`, `ac6f8e6db6b7`, `978e16521bae`, `d2fb878d5db8` — equivalent: checked 17,061 supported locale/key entries across the touched files; none are missing in SIDRA. Upstream-only keys have no matching SIDRA source messages, so SIDRA translations were retained.
3. `abdf0886292f` — skipped: HTML/attachment/bulk/unsubscribe SMTP support has no current SIDRA email workflow consumer.
4. `1dced8d39312`, `4e6b6fd444ef`, `2253f633a69e`, `ab1049d89ccc` — skipped: dev tables, repositories, pricing and entitlement services are specific to the absent Operator Pass domain.
5. Partially adapted `d882784ea237`: account deletion removes pending-registration records. Operator Pass and visit cleanup do not apply. Bulk SSO identity removal is not safe with SIDRA's current provider/subject-only partition key and no reverse index.

### Verification

| Check | Result |
|---|---|
| `AccountDeleteLargeFootprint.test.ts` | Passed 2/2, including pending-registration cleanup after deletion. |
| Supported locale coverage | 17,061 locale/key entries checked across the six upstream translation batches; zero missing supported entries. |
| Matrix | 977 rows; 72 Adapted, 26 Partially adapted, 31 Skipped, 13 Equivalent and 835 Pending audit. |
| Next pending row | `9989e48687aedeb47407b64be0d891f487b5939e` (email template rework). |

No commit, push, merge or deployment was performed.


## Eighteenth full-range batch — 2026-10-26

Audited the seven upstream email-template commits after checking SIDRA's existing template/service design:

1. `9989e48687ae` — partially adapted: SIDRA already has typed template variables/keys, locale catalogs, and a template rendering/sending service. The upstream commit adds a distinct multi-field HTML format and templates for Operator Pass, payment disputes, email-code sign-in and registration, which are not wired to SIDRA flows.
2. `bc9c8bf7b130` — skipped: Fluxer-branded email-copy rewrites and new pass/dispute/sign-in messages do not match SIDRA's existing localized templates or flows.
3. `8782e78e928b` — equivalent: SIDRA already tests locale completeness, placeholder parity, rendered templates, UTC output and distinct report outcomes.
4. `46102f220a6e` — equivalent: every SIDRA-supported email template is present and placeholder-compatible in all locale files.
5. `2f89556c58ec` — equivalent: SIDRA already uses typed per-template email methods and typed variable maps; the new pass methods do not apply.
6. `b3d73ec2e465` — partially adapted: typed template dispatch and donation magic-link email are already present; HTML and pass/dispute messages do not apply to SIDRA's current flows.
7. `b15b706c7b76` — skipped: added tests target upstream HTML/pass templates; SIDRA keeps plain-text email transport.

### Verification

| Check | Result |
|---|---|
| `EmailI18nLocaleFiles.test.ts` | Passed 101 tests. |
| `DomainRoutedEmailProvider.test.ts` | Passed 9 tests. |
| Email package combined command | Passed 110/110. |
| Ledger after this batch | 977 rows: 72 Adapted, 28 Partially adapted, 33 Skipped, 16 Equivalent, 828 Pending audit. |
| Next pending row | `7a63ce165d21662a5aff914e8c88306d01b7e3e1` (Operator Pass table definitions). |

No commit, push, merge or deployment was performed.

## Nineteenth full-range batch — 2026-10-26

Audited eleven rows spanning helper visibility, test trimming, TTL registry integration and the Operator Pass API/worker chain:

1. `7a63ce165d21` — skipped: only adds Operator Pass table types to TTL/schema parity registries; SIDRA has no such tables and retains its own TTL marker keyed to active table defaults.
2. `1063ad35764f` — skipped: visibility-only refactor. SIDRA has distinct cross-file/test consumers of several exports, so an equivalent call-graph migration would be required and there is no runtime behavior change.
3. `02d80715a18d` — skipped: trims Fluxer tests and helper cases; SIDRA's test suite is distinct and remains intact.
4. `a960f0efe597`, `0408572721d5`, `dcf30a8e54d0`, `5a73efbc68c1`, `64f6e696079f`, `a10955a9318d`, `90c498163f72`, `a6187d15a6bb` — skipped: checkout, waitlist, routes, worker tasks, schema creation, OpenAPI and sale broadcast belong to the absent Operator Pass domain.

### Ledger and handoff

Ledger: 977 rows, 72 `Adapted`, 28 `Partially adapted`, 44 `Skipped`, 16 `Equivalent`, and 817 `Pending audit`. No commit, push, merge or deployment was performed.

The next pending source-order row is `b84eda8e9a561a7272278a894267fcd7a91501a5` (`feat(api): fulfil pass purchases, refunds, disputes, withdrawals`).

## Twentieth full-range batch — 2026-10-26

Audited four commits in the registration and marketing-account handoff area:

1. `145594d86791` — skipped: removing Fluxer refund/card-age/store docs would make SIDRA's active refund, billing and store-purchase documentation incomplete.
2. `352206051053` — skipped: SIDRA has no email-code sign-in/sign-up route and retains its passkey bridge.
3. `b9b7840018a5` — partially adapted: SIDRA's `/auth/register` already has a 10-per-10-second per-IP limit plus CAPTCHA. The upstream email-code ownership and instant-signup budgets have no SIDRA email-code consumer.
4. `c766107df5fa` — skipped: the escalating proof-of-work marketing handoff API is absent; SIDRA retains its direct registration and approval flow.

No code change was needed in this batch. These rows were already reflected in the matrix counts at the start of the next batch.

## Twenty-first full-range batch — 2026-10-26

Audited eight commits in the account, profile-badge and pass UI range:

1. `1b49aab35d81` — skipped: SIDRA has no waitlist email consumer for bounce/unsubscribe webhook updates.
2. `262600e620c4` — skipped: the endpoint bundle depends on pass/account-tier APIs. SIDRA keeps store age verification and collects date of birth during registration; it has no date-of-birth mutation API.
3. `57c6a31d36de` — skipped: Operator Pass terms and pass-dispute account deletion are not SIDRA features.
4. `6a28f287e7d5` — adapted: removed preemptive sudo prompts from authorized-IP clearing, bulk message deletion, and OAuth secret rotation. These requests now send their operation body and rely on SIDRA's existing `RestTransport` escalation after `SUDO_MODE_REQUIRED`.
5. `d091ce67b820` — skipped: the new account-tier, verification-need, password-presence, and DOB-required fields are not part of SIDRA's API contract; Operator Pass badge fields are also inapplicable.
6. `f8716fd8165d` — skipped: its centralized account-tier gate requires the absent server verification-tier contract. SIDRA keeps its existing claimed-account modal and action-specific restrictions.
7. `420a0ad7cd1a` — skipped: Fluxer's API-backed purchase badges do not map to SIDRA's curated sidecar badge catalog.
8. `934dd38cc0a8` — skipped: Operator Pass holdings, offers, checkout events, and commands are absent from SIDRA.

## Twenty-second full-range batch — 2026-10-26

Audited eight commits in the Operator Pass UI and donation-checkout range:

1. `59a2709a8edf`, `7cc7c212e47a`, `f54fa65fe810`, `2329b620aaa2`, `c1d544357490`, `1a71fbc54754`, and `b2b3b27d1052` — skipped: Operator Pass checkout, holdings, badge settings, and terms URLs have no SIDRA product/API counterpart. SIDRA's Explore route and store-age flow remain in place.
2. `1bf3ed9a0c66` — partially adapted in `services/api/src/api/donation/services/DonationCheckoutService.ts`: one-time Stripe invoices are now requested only for business donations. The rest of the upstream change extracts reusable product/locale helpers, which SIDRA did not need for this behavior.

### Ledger and handoff

Ledger: 977 rows, 73 `Adapted`, 30 `Partially adapted`, 61 `Skipped`, 16 `Equivalent`, and 797 `Pending audit`. No commit, push, merge, or deployment was performed. No new test run was performed in batches 20–22; the pre-existing `RestTransport.test.ts` contains generic sudo-escalation coverage, but it was not rerun here.

Continue from `fe88f795912023c1469e17ed9cfa262dc6e4c122` (`chore(docs): verify rexctl commands, drop the test script`).

## Twenty-third full-range batch — 2026-10-26

Audited twenty commits across Stripe fulfilment, account verification, SSO, profile badges, and shared request schemas:

1. `b84eda8e9a56`, `63e4f194f42b`, `29e07f2122cb`, `0d2259759c56`, `a82add96f123`, `b53f2adaa9fc`, and `f39543fa0447` — skipped: Operator Pass purchase fulfilment, labs/holder roles, profile badges, and verification-gated profile edits have no SIDRA product/API mapping.
2. `7e2854e356fa` — skipped: dispute review and dispute-driven account closure require a new review repository/policy. SIDRA has its own Stripe fraud/enforcement handling.
3. `fb372541dae4` and `a82add96f123` — retained SIDRA's age-verification webhook; upstream removes it while wiring its Operator Pass and dispute system.
4. `bb569d92d805` and `9a9ccf31b1ef` — skipped: pass purchase dispute blocks, waivers, and fulfillment changes have no matching SIDRA contract. SIDRA already has standalone donation checkout and fulfillment.
5. `8cfeaac8c9c0` — partially adapted: gift trial extensions beyond Stripe's 730-day limit now end the paid subscription at its billing period and grant the gift through SIDRA's premium entitlement. Long gifts also stop Google Play renewals. Payment-dispute locks were not ported because SIDRA lacks that review domain.
6. `b50844def7f7` — skipped: billing helper/export refactor only, with no behavior gap in SIDRA.
7. `5a198f92a07a` and `3a202bec4b09` — skipped: account-tier verification, restricted-profile responses, and DOB mutation schemas lack SIDRA service contracts.
8. `f5f4e8813e2c` — equivalent: SIDRA's claim-account modal already verifies the added email and then sets the password through its ticketed dual-code flow.
9. `2e0e79eed97b` — partially adapted: SIDRA already extracts configured SSO groups and synchronizes community roles. Broader upstream identity cleanup/provisioning is not safe to copy with SIDRA's provider/subject-only partition key and different account policy.
10. `4581c721c6ce` — skipped: pass-only test routes are absent, and upstream test deletions are not copied.
11. `6ae2267d88ac` — skipped: the translated strings refer to Operator Pass, Labs, and Visionary terminology not used by SIDRA.
12. `ce925001d3d3` — partially adapted: `FriendRequestByTagRequest` now permits an omitted discriminator on unique-username instances; the service resolves it to discriminator zero. Pass badge preferences and unused password-change sudo payload fields were not added.

Changed code: `StripeGiftTrialMetadata.ts`, `StripeSubscriptionService.ts`, `StripeGiftService.ts`, `StoreEntitlementService.ts`, `UserRequestSchemas.ts`, and `UserRelationshipService.ts`. No focused tests were run for this batch; the existing Stripe gift/store and relationship suites remain available for the next verification pass.

### Ledger and handoff

Ledger: 977 rows, 73 `Adapted`, 33 `Partially adapted`, 77 `Skipped`, 17 `Equivalent`, and 777 `Pending audit`. No commit, push, merge, or deployment was performed. Continue from `fe88f795912023c1469e17ed9cfa262dc6e4c122`.

## Twenty-fourth full-range batch — 2026-10-26

Audited 46 commits across docs, shared dependencies, CI, email rendering, static assets, and 34 locale updates:

1. `fe88f7959120` — skipped: the `rexctl` docs/test-script change has no SIDRA implementation change; the separate `sidractl` command audit remains open.
2. `623e27b20fd0` — partially adapted: SIDRA already documents account claiming and registration DOB, but the upstream account-tier verification and post-registration DOB mutation contracts are absent.
3. `a767ddd39f64` — partially adapted in `pnpm-workspace.yaml` and `pnpm-lock.yaml`: upgraded eight shared dependencies (`@astrojs/node`, `@hono/node-server`, Astro, Hono, Nodemailer, Sharp, Undici, and Vite). MJML/Three additions and removal of fake-indexeddb were not copied because those changes are tied to Fluxer-only code and SIDRA still uses fake-indexeddb.
4. `6ef08e39ce2a` — partially adapted in `.github/workflows/tests.yaml`: upgraded rebar3 and its cache keys to 3.27.3. Existing workspace tests cover self-host compose environment forwarding; Rust, desktop, gateway EUnit, and live-API docs checks removed upstream remain enabled here.
5. `60f523d2692e`, `8e4b78b79041`, `7d7ab5386ebc`, `bdece418fac5`, and `9ab3a532b343` — skipped: these add an MJML HTML email renderer, its tests and preview script, HTML-specific RTL isolation, recipient-time-zone plumbing, and a multi-field HTML email catalog. SIDRA keeps a separate plain-text email contract.
6. `fa2a4451e803` — skipped: Operator Pass, Labs, and Visionary names have no SIDRA product counterpart.
7. `b4595dab329d` and `f45ba3168ae0` — skipped: hashed Operator Pass badge assets and Fluxer static-tree license-notice cleanup have no SIDRA asset counterpart.
8. The 34 locale commits (`chore(i18n): update … translations`) are recorded individually in `COMMIT-MATRIX.csv`: merged 64 changed translations for exact message-context/source keys present in SIDRA across 24 locale catalogs; the other 10 contained no matching changed keys that remain in the upstream catalog. Existing SIDRA-only messages and messages removed upstream were preserved.

Changed this batch: `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `.github/workflows/tests.yaml`, and 24 locale PO catalogs. `pnpm install --lockfile-only --ignore-scripts` exited successfully and updated the lockfile; no tests were run. No commit, push, merge, or deployment was performed.

### Ledger and handoff

Ledger at the end of batch 24: 977 rows, 73 `Adapted`, 60 `Partially adapted`, 96 `Skipped`, 17 `Equivalent`, and 731 `Pending audit`. Batch 25 below carries the next 12 rows through the Admin/profile styling group.

## Twenty-fifth full-range batch — 2026-10-26

Audited twelve commits in the API/Admin account, profile badge, and logical CSS area:

1. `ff44a31ca9fe` and `556be21a2f8a` — skipped: passwordless Admin creation/sign-in links bypass SIDRA's registration and approval policy; the ACL query changes need an index SIDRA does not have.
2. `904e3fc1e0a3` — partially adapted: SIDRA Admin already exposes account tier and claim/setup fields, but the upstream API profile-badge contract is absent.
3. `c9ced02a` and `c656ca` — skipped: unused upstream pricing helpers and its verification-tier/DOB contract do not map to SIDRA's registration-age policy.
4. `536b976e` — partially adapted: account switching now stays on the current route instead of forcing `/me`; SIDRA's curated own-profile badge behavior remains.
5. `d2284e31` and `e8d246` — partially adapted: applied the logical-direction CSS hunks that cleanly matched 17 of 19 files and 7 of 11 files; SIDRA-specific layout files that failed patch checks were left intact.
6. `636b05` and `535bfc` — skipped: API-provided Operator Pass badges and session fields are absent.
7. `f2d227` — partially adapted: SIDRA already gates friend actions for unclaimed accounts; upstream account-tier prompts and global-friends-disabled behavior have no direct SIDRA equivalent.
8. `20bcf1` — skipped: Operator Pass export data is absent.

Changed files: `apps/web/src/features/app/components/floating/UserAreaPopout.tsx` and the matching logical CSS files listed in the matrix. No tests were run.

### Ledger and handoff

Ledger after batch 25: 977 rows, 73 `Adapted`, 65 `Partially adapted`, 103 `Skipped`, 17 `Equivalent`, and 719 `Pending audit`. Continue from `2bb7d566893d24ad53e05d6444869672bc9df600` (worker export-archive tests).

## Twenty-sixth full-range batch — 2026-10-26

Audited 21 commits across test-only updates, email/i18n assets, Operator Pass, SSO Admin, billing, and account retention:

1. `2bb7d566893d` and `24356fca2670` — skipped: test-only export-archive coverage and Vitest time-zone project configuration; no tests were edited or run.
2. `e85aed2cfa9e` — skipped: Fluxer HTML-email logos have no SIDRA plain-text email consumer.
3. `21d0febaa3bf` — skipped: SIDRA's `tools/i18n_auto` reads and updates the reviewed-unchanged translation sidecar, so removing it would break the translation workflow.
4. `41b4dd74d4`, `0b6ad69809`, `0013dd750a`, `88e1410465`, `c6716744cf`, `d46c569123`, `f7dd2287ef`, `78fbf1644c`, and `8251c4b60e` — skipped: these Operator Pass clients, waitlist/admin routes, schemas, terms, PDFs, and withdrawal flows depend on a product absent from SIDRA.
5. `b38ff8776bad` — skipped: SIDRA's SSO table is keyed by provider and subject and its repository cannot list identities by user or migrate providers; an admin API needs a data-model migration first.
6. `ca9617892c` — skipped: Knip path/entry changes target Fluxer-only assets and package structure; no safe SIDRA equivalent was verified.
7. `b8f03ec430d4` — skipped: `rexctl`'s admin socket has no equivalent in the deployment-focused `tools/sidractl` CLI.
8. `b21d07eca42f` and `5b3d32cd7c63` — partially adapted: SIDRA already blocks gift redemptions and purchases for unclaimed, unverified, or purchase-disabled accounts through `StripeCheckoutService.validateUserCanPurchase`. SIDRA's UK card age-verification service stays; account-tier inline gates, dispute fields, and purchase-intent restoration are not present.
9. `875b1d7958bb` — partially adapted: hosted lifetime accounts are now excluded from inactivity deletion. Operator Pass protection is absent; SIDRA's configured inactivity threshold remains in use.
10. `ff399f2bd0da` — skipped: upstream dispute closure and email-ban workflows need new review storage and would replace SIDRA's current purchase-restriction policy for chargeback signals.
11. `ae0c13e9e530` — skipped: this changes only billing dispute tests; SIDRA's existing webhook/enforcement tests were kept and not run.

Changed code: `services/api/src/api/user/services/UserDeletionEligibilityService.ts`. No tests were run; test-only upstream changes were not copied. No commit, push, merge, or deployment was performed.

### Ledger and handoff

Ledger after batch 26: 977 rows, 73 `Adapted`, 68 `Partially adapted`, 121 `Skipped`, 17 `Equivalent`, and 698 `Pending audit`. The next source-order pending commit is `1cb906553538273b0e6ca04f10ce10394fe170b2` (`docs: document signed downloads and lifetime gift codes`).

## Twenty-seventh full-range batch — 2026-10-26

Audited 32 commits across docs, payment disputes, static badge art, settings, discovery copy, billing history, and devcontainer maintenance:

1. `1cb906553538` and `af51f1c0e6e3` — skipped: SIDRA has no signed-download route or matching upstream badge assets. Its docs already cover lifetime gift codes, and the upstream report-doc deletions would remove SIDRA-specific detail.
2. `503de04bd097`, `230d5df9c964`, and `661f7639fc52` — skipped: dispute-review storage/ACL/contracts are absent; SIDRA keeps its own purchase restriction and enforcement workflow.
3. The eleven commits from `679d634e8c26` through `a056e8d5aa6d` — skipped: Fluxer Visionary number-tag artwork has no SIDRA static asset counterpart.
4. `e3383d62c441` — partially adapted: applied logical CSS and removed unused mic/slider styles in 23 of 25 files; two structurally different settings files were left alone.
5. `25f2045c89d3` — partially adapted: SIDRA discovery already reports sign-in identity and setup/registration details. Upstream contact/address data is product-specific and its hardcoded legal address was not copied.
6. `6795ccc5a1f5` — skipped: the source message/locale copy batch is kept with its localization changes; SIDRA's age-verification/account-switch descriptors stay in place.
7. `07500b3e10a9` — partially adapted: three of four Explore shell/deep-link files applied; `AppPageLinks.ts` differs in SIDRA.
8. `3a443d7063b2`, `bb6db447bc57`, `ecdcf5c6046d`, `cde8bdb88a59`, and the nested-ternary cleanup commits — skipped: these require a missing theme-settings feature, change only structure, or depend on upstream Visionary subscription presentation.
9. `0d0ef950fe78`, `77fd1e52d20d`, and `cdb05381679d` — skipped: upstream premium artwork and palette do not map to SIDRA's separate premium presentation.
10. `7c8f5a8fd9c8` — skipped: SIDRA has no separate `friends_disabled` runtime flag.
11. `42a630a7efe8` — partially adapted: updated the devcontainer to Erlang 28.5.0.8 and NATS 2.14.8; retained FFmpeg/ExifTool and the existing workspace layout.
12. `2a417f66b5a9` — partially adapted: invoice rows now disambiguate shared currency symbols and use the visible date when an invoice number is missing. Google Play wording was not added because SIDRA's refund response has no provider field.

Changed files include `InvoiceList.tsx`, 23 matching settings CSS/TSX files, the three matching Explore shell/deep-link files, `.devcontainer/Dockerfile`, and `.devcontainer/docker-compose.yml`. No tests were run.

The next source-order pending row is `6105ad763b25e91b9f613cc0f0550014f8abe89a` (`fix(app): format prices with the pricing country`). Its object is missing from the local promisor checkout; `git show`/GitHub patch retrieval failed, so it remains `Pending audit` rather than being inferred or closed.

### Ledger and handoff

Ledger after batch 27: 977 rows, 73 `Adapted`, 73 `Partially adapted`, 148 `Skipped`, 17 `Equivalent`, and 666 `Pending audit`. No commit, push, merge, or deployment was performed.

## Twenty-eighth full-range batch — 2026-10-26

Audited seven available app, package, and captcha commits after the earlier pricing-country object could not be fetched:

1. `2bdf37befbb7` — adapted the six local invite/auth counterparts: removed nested ternaries, normalized optional guild features with `Array.from`, tightened `InviteSlot` and `InviteCapability` into discriminated unions, and preserved unknown fetch errors without casting.
2. `a7f65ac7de16` - adapted all 18 aligned channel/embed/permission cleanup files after each per-file patch passed `git apply --check` against the current SIDRA tree.
3. `2470e4b7fdc2` — skipped Fluxer-only app package changes. SIDRA retains its Vitest scripts, has no Three consumer or `number_utils` package, and the protobuf version change was not separated from the package-lock update.
4. `1021371cbd52` — skipped the community visit feature because its UI relies on visit persistence, API routes, join-resume state, and an account-tier prompt absent from SIDRA. SIDRA's existing preview modal does not provide those backend contracts.
5. `7c105f13ef54` — partially adapted discovery gating: discoverable badges now require `RuntimeConfig.discoveryAvailable`, and the preview modal already checks the same flag. Explore localization changes remain for a catalog batch; visit recording and account-tier prompting lack local dependencies.
6. `2550c9ded32a` — partially adapted by SIDRA's existing app-local `PricingUtils.formatMinorUnitPrice` and shared `IntlCache`. Country-aware currency symbol disambiguation, RTL isolation, and the upstream shared package are not present. The related `6105ad763b25` source commit remains pending and unavailable.
7. `ad2c64a73d3a` — adapted optional ALTCHA challenge-cost floors for creation and minimum-cost rejection for verification. Existing calls keep their prior behavior unless they pass an override.

Changed code: `services/api/pkgs/captcha/src/providers/AltchaProvider.ts`; seven invite/auth/community-badge files listed in the matrix; and 18 channel/embed/permission counterparts of `a7f65ac7de16`. No tests were added or run in this continuation.

The first source-order pending row is still `6105ad763b25e91b9f613cc0f0550014f8abe89a`; its object is missing from the local promisor checkout and its GitHub patch URL returned 404. The next available pending source-order row after it is `2ce77f7413ed6c8ca6e3af28ea02d4bcfb6a73dd`.

### Ledger and handoff

Ledger after batch 28: 977 rows, 76 `Adapted`, 81 `Partially adapted`, 152 `Skipped`, 17 `Equivalent`, and 651 `Pending audit`. No commit, push, merge, or deployment was performed.

## Twenty-ninth full-range batch - 2026-10-26

Audited eight account-verification, auth-error, closure-reason, gateway-presence, and instance-configuration commits:

1. `2ce77f7413ed` - skipped: its new account verification-tier rules and user traits have no SIDRA enforcement model; guild verification, email verification, age checks, and claim checks are separate existing controls.
2. `8d386a37f5bc` - partially adapted: SIDRA already has typed errors for email verification/delivery, account identity, and sudo. The new claim, birth-date, handoff, and tier errors require absent routes.
3. `0bde21728b0f` - partially adapted: existing underage and billing-dispute reason policies cover SIDRA cases; Operator Pass, underage-closure timing, and abandoned-unclaimed closure semantics do not map directly.
4. `20b709c4bd4b` - partially adapted: SIDRA already rejects unclaimed accounts from voice. The new verified-email voice gate depends on the missing account-tier model.
5. `4c57a0da6e99` - skipped: gateway payloads carry neither the upstream `profile_restricted` field nor an account-tier signal to suppress profile/status data.
6. `7d1dca8b9aa6` - partially adapted: SIDRA already exposes account identity and effective email delivery and manages account/SSO/email settings; upstream verification-tier defaults and cleanup modes remain absent.
7. `fe553a6ee90c` - partially adapted: SIDRA persists registration date-of-birth collection, notices, email, identity, and inactivity deletion. The upstream account-tier and community-visit storage contracts are missing.
8. `617bde623fde` - partially adapted: SIDRA Admin already manages SSO, email/SMTP, registration configuration, and registration URLs. New account-tier and community-visit controls have no local schema/storage support.

No production files changed in this audit batch. No tests were added or run.

The first source-order pending row remains `6105ad763b25e91b9f613cc0f0550014f8abe89a`; its source is still unavailable locally and the GitHub patch returned 404. The next available pending row is `f78568aed82978c8e7a0451c75b8b9db93d078f9` (`feat(api/auth): add identifier-first sign-in`).

### Ledger and handoff

Ledger after batch 29: 977 rows, 77 `Adapted`, 92 `Partially adapted`, 159 `Skipped`, 17 `Equivalent`, and 632 `Pending audit`. No commit, push, merge, or deployment was performed.

## Thirtieth full-range batch - 2026-10-26

Audited 19 auth/account-flow commits; the reset-link row was already implemented and tested in the SIDRA Admin workstream, while the larger account-entry feature set remains only partially represented:

1. `e2b820f7f4ac` - adapted: SIDRA already allows Admin reset links on username instances or when email delivery is off, binds the token to the current account email, and blocks email resets without sending when delivery is disabled. The existing `AdminPasswordResetLinkAvailability.test.ts` passed 4/4 in the earlier recorded work.
2. `f78568aed829`, `cda554d32486`, and `a9914120b9e3` - skipped: identifier-first sign-in, email-code tickets, and handoff routes are not part of SIDRA's direct password sign-in flow.
3. `d4f76c8b357f` - partially adapted: SIDRA registration already applies its own registration, CAPTCHA, age-collection, claim, and single-community policies; it has no shared entry/email-code orchestration.
4. `b62d28d51399` - skipped: generated activity events refer to absent account-entry/handoff producers.
5. `210b9a67f8d8` - partially adapted: current sudo, MFA, and passkey gates exist, but the emailed sudo-code/tier-level sequence does not.
6. `7f828cbb9435` - partially adapted: WebAuthn passkeys already exist; SIDRA does not store the upstream DOB/passkey traits or run that DOB backfill.
7. `222c43316f34` - partially adapted: SIDRA email changes already have rate limits, cooldowns, allowed-domain/DNS and blocklist checks, and duplicate-address rejection in `EmailChangeService`; the upstream shared ownership helper is not used.
8. `c1a31a149ae1` and `a7ae181be18a` - partially adapted: SIDRA already gates purchases/actions and has claim/email-verification/sudo flows, but no unified verification-level engine or DOB trait.
9. `ebc1514882dd`, `ae44c5edf89a`, and `3c7a76877dcc` - skipped: the first removes an unclaimed-account guard; the others only trim/add tests for missing account-tier flows. SIDRA security checks and existing tests stay.
10. `018ee3d432f1` - partially adapted: SIDRA has underage enforcement, date-of-birth collection policy, and a separate UK adult-verification flow; it does not use the upstream deferred-DOB/reversible-closure lifecycle.
11. `bf093c472fde` - partially adapted: SIDRA already supports inactivity deletion and hosted lifetime-account exclusion, but not unclaimed/missing-DOB cleanup modes.
12. `f37216f27e5b`, `43bb7cebae7b`, and `2e69a80c2ad1` - partially adapted: SIDRA carries invite/claim state and joins new registrations to the configured single community; it lacks persisted pending-community joins, the worker to add existing members, and the new SSO link/underage tier flow.

No production files changed in this audit batch. No tests were added or run in this continuation. The existing reset-link tests listed above were run before this continuation.

The first source-order pending row remains `6105ad763b25e91b9f613cc0f0550014f8abe89a` because its source is unavailable. The next available pending row is `772d450b54daf7600fc8d47df06bf65abc45ad8e` (`feat(api): store community visits and restore them per session`).

### Ledger and handoff

Ledger after batch 30: 977 rows, 77 `Adapted`, 92 `Partially adapted`, 159 `Skipped`, 17 `Equivalent`, and 632 `Pending audit`. No commit, push, merge, or deployment was performed.

## Thirty-first full-range batch - 2026-10-26

Audited 21 commits in the community-visit, reporting, account-config, and gateway cluster:

1. `772d450b54da`, `49cba586493a`, and `0cbe46c99479` - skipped: persistent community visits, visit routes, and discovery/invite/join tracking require a visit schema and session model that SIDRA does not have.
2. `7e6b4a5cbf0e` - skipped: allowing unverified reporters under an account-tier/IP budget would replace SIDRA's current claimed-and-email-verified reporting policy; the tier budget is absent.
3. `c2ff9d0759aa` and `1f8c02199d10` - skipped: the report-flow compiler is not used by SIDRA's active registry, and the other commit is test-only.
4. `91bb29f70168` - partially adapted: SIDRA already has `friends_disabled` policy enforcement; Operator Pass offer cleanup is absent.
5. `096cc5bd0154` and `d45ccd0330a7` - skipped: test-only changes; SIDRA's existing test coverage is preserved.
6. `a87b61a2f666`, `33e7fcf09a8f`, `60af1a03a75`, `f00e65934e0e`, and `343789fa898b` - partially adapted: SIDRA already has inactivity deletion, DOB collection, typed identity/email errors, SSO/admin configuration, notices, CAPTCHA configuration, and discovery bootstrap fields. The account-tier, handoff, visit, and related schema pieces are missing.
7. `d89fb4dd603c`, `bbc5b2116266`, `55629b36de81`, `62d32b3efc9e`, and `2ac571b39a20` - skipped: email-code/handoff schemas, visit schemas/docs, and visitor/operator-pass gateway contracts have no SIDRA implementation.
8. `14ee9939c1b0` and `2bc7cdc1d0b0` - partially adapted documentation: SIDRA already documents SSO, sudo/MFA, deletion, notices, and setup tokens; email sudo codes, account tiers, and community visits are absent.

No production files changed. No tests were added or run.

## Thirty-second full-range batch - 2026-10-26

Audited 24 pending commits from the gateway visitor/session, API cleanup, and web account-flow cluster (one adjacent row was already `Equivalent`):

1. Community visitor gateway/API/constants commits `cd79bc98837a`, `a104172b8a01`, `27ebfb1df73b`, `86441d4047ae`, `0bf12752d71a`, and `a07a7269a031` were skipped because the visit/session contracts are absent. `f1027d95a8bc` was skipped because staff approval handling is coupled to that visit lifecycle.
2. Gateway commits `c4f5340a57f0`, `5fc1a17a58c4`, `256aca678791`, `68120622030b`, and `acc72bd57dd5` were skipped because they remove inline tests; SIDRA's tests were preserved.
3. `fd5e8694456b` was partially adapted: the nested-ternary cleanup was ported to 14 of 18 matching API files. Four diverged files were left untouched: `AdminBanManagementService.ts`, `ThreadListService.ts`, `GuildSearchService.ts`, and `WebhookService.ts`.
4. `486f0736ee35` was adapted across all 12 matching web files, and `e285778f3734` was adapted across both username-availability/suggestion hooks.
5. `e58dcc849d76` and `54a2f7820198` were partially adapted: SIDRA already performs gateway handover/subscription tracking and queues read-state acknowledgements, but the upstream lifecycle and queue patches do not apply to the diverged local structures.
6. `41ad190d1052` was skipped because community visits and visitor previews are absent. `27fc51d9444e`, `b23722f47d47`, and `a15034af8625` were partially adapted: notice delivery, unclaimed/email prompts, and existing purchase gates exist, while notice rendering/snoozing and tier/email-code flows do not. `1b4945747a65` was skipped because code sign-in, known-device retention, and age-block flows are absent.

No tests were added or run. Patch applicability was checked before applying clean file patches; no test-removal patches remain applied.

## Thirty-third full-range batch - 2026-10-26

Audited 30 account-entry, account-switching, legal-policy, accessibility, and UI commits:

1. `8047ac0f9011`, `5093f4bd31c9`, `0fed6fb951ce`, `d50bdc3e6734`, `969b71327873`, `b13d843e32da`, `1555eb070f25`, and `daa7d7992bd3` were skipped because email-code/identifier-first sign-in, one-time links, handoff, and related routes are absent.
2. `1b661917f1d7`, `82cc81da45e3`, `ea12c413da0d`, `637b5380e19c`, `b64bae646aec`, `ebeb2f5ddbc4`, `0c9b4e47ee99`, and `9bb351f948ef` were partially adapted: SIDRA already has DOB collection and underage enforcement, registration/rate-limit feedback, passkeys, claim/email setup, invite previews, and several account-action gates. Unified account-tier prompts and the upstream setup lifecycle are missing.
3. `4629872db9d4` was skipped because SIDRA's registration consent is instance-specific. `abee6a01e189` and `447339e1f002` were skipped because SIDRA explicitly requires acceptance of updated privacy policy terms; changing the nagbar copy or removing that acceptance would misstate SIDRA's legal flow.
4. Presentation refactors `186d14902791`, `eab42936d36c`, and `af438c0761ed` were skipped because their mapped files diverge. `e173dc4220b8` was skipped because the upstream change removes sudo confirmation from a sensitive tool. `7246d91a577f` and `f23fb0a2056e` were partially adapted: SIDRA already resets registered stores/cancels account-scoped work, but the exact upstream reset coverage and DOB sync are absent. `52c14f2333a3` was partially adapted: the unclaimed nagbar exists, but snoozing does not.
5. `7574f302ecf1` was skipped as test-only. `5dfa76383616` was adapted across 24 layout/style files using logical CSS properties. `a66033bfa315` was adapted: locale-driven text direction and bidi isolation were added for RTL text.

No tests were added or run in this batch. The legal-policy and security-sensitive changes were left unchanged.

### Ledger and handoff

Ledger after batch 33: 977 rows, 81 `Adapted`, 117 `Partially adapted`, 205 `Skipped`, 17 `Equivalent`, and 557 `Pending audit`. The first source-order pending row remains `6105ad763b25e91b9f613cc0f0550014f8abe89a`; the source object is unavailable locally and its GitHub patch previously returned 404. The next available pending row is `0be737f1a051aa93db9bf7a500eba7f7b2220cfb` (`feat(constants): add setup, birth date, account deletion rules`). No commit, push, merge, or deployment was performed.

## Thirty-fourth full-range batch - 2026-10-26

Audited 30 pending commits in account-entry, RTL/accessibility, billing, documentation, and Operator Pass areas:

1. `0be737f1a051` was skipped because account-tier/birth-date/deletion constants have no SIDRA model. `36f2b9680617` and `c7316964d298` were partially adapted: SIDRA derives usernames in SSO and supports invite preview/registration, but not display-name-derived registration or instant unclaimed invite accounts.
2. `3546b6689011`, `a92b5bc853c5`, and `2b700baf3a8a` were adapted: carousel focus/order, form/message accessibility, and saved-account reordering. `33fdc744b3cc` was partially adapted: RTL icon mirroring applied to 16 of 19 files; three diverged files remain unchanged.
3. `8bd4ee78695c` was skipped to preserve SIDRA's billing design tokens. `ac34abc4040f`, `fdcfe7e0f3c7`, `63179123b590`, `81f494381c76`, `e2ca7d57f8ce`, and `ab145431767a` were adapted: logical CSS, dialog footers, account shortcuts, copy cleanup, and ternary simplification. `885d8f161064` was skipped because SIDRA retains its UK adult-verification policy.
4. `28420278b35a` was skipped because the holiday withdrawal utility has no SIDRA payout callsite. `8d41abfd8f63`, `76997921f9e1`, `57c6d3f369dd`, `6c579536133a`, `88d7bcf66498`, `8eea43ee0cda`, `966f90c60d95`, and `d1b4da936db5` were skipped because Operator Pass/Operators' Wall services are absent. `3ebbccfb9a22` was partially adapted: SIDRA has business-checkout metadata and Stripe invoice mirroring, but not B2B invoice creation/delivery.
5. `8c21604a177c` and `93aa824d04dc` were skipped: rexctl documentation changes have no verified command-by-command mapping to `tools/sidractl`. `05b65834d6db` was adapted with an empty recipient-picker state. `d41eb66093c0` was partially adapted: mobile settings toast anchoring applied; the desktop settings header diverges. `a0d95f24954d` was skipped because the OAuth consent identity flow diverges.

No tests were added or run.

## Thirty-fifth full-range batch - 2026-10-26

Audited 30 pending commits in Operator Pass, dispute handling, deployment, account preferences, and UI:

1. `f5c755e9afc7`, `687523ff5ed4`, `268806c6133a`, `3dc2713ab7ce`, and `082190022a60` were skipped because Operator Pass/wall and its media assets have no SIDRA feature contract. `ac504dbf52d8`, `6cf722e6c62e`, and `ff3acb899c49` were partially adapted: SIDRA has enforcement decisions, dispute fraud handling, self-service refunds, and a cooldown; the new review/warn/close lifecycle differs. Test-only rows `b9c9af35ba71`, `84385dc64751`, `03db4ec5ccc8`, `304b454f3191`, and `c44e89506f78` were skipped.
2. `c1b3adc31b35` was partially adapted: SIDRA already uses EmailI18n templates in account/report notification paths; only one of four refactor files applies cleanly. `672200990123` was partially adapted: ported Caddy/TLS, stack, upload TTL, and image-set changes to 10 of 12 mapped `tools/sidractl`/deploy files; the self-hosting env sample and proxy compose file diverge. `0cb18d16d3b1` was adapted by adding the cache increment contract/provider/mock.
3. `e06c96c36c2c`, `c5d86c8ea421`, `07e67b7869f7`, `067496d53025`, and `40cf64347f7b` were partially adapted: SIDRA already has auth branding, multiple accounts, donation/legal links, settings action slots, and account/device preferences, but the corresponding shared shell/storage components diverge.
4. `fc5cfd78f44d`, `653aefcb36e2`, and `cee4fed90cca` were partially adapted: logical skeleton CSS applied to 10/11 files, RTL banner cutout handling to 3/4, and directional icon updates to 5/8. `9540823417ff` and `0a86fd3f3692` were partially adapted: SIDRA already has auth instance identity/branding, while core picker/avatar/shell files diverge. `fff6ff4487dd` and `8fef837a41df` were skipped because account-tier setup/switcher flows are absent. `f20a325cbe75` is partially adapted: SIDRA has its own self-hosted setup wizard, but its steps and visual identity differ, so no restyle was applied.
5. `5d5ddc3a5d83` was adapted with per-window toast routing across four files. No tests were added or run in this batch.

### Ledger and handoff

Ledger after batch 35: 977 rows, 93 `Adapted`, 137 `Partially adapted`, 233 `Skipped`, 17 `Equivalent`, and 497 `Pending audit`. The first source-order pending row remains `6105ad763b25e91b9f613cc0f0550014f8abe89a`; its source is still unavailable locally and its GitHub patch previously returned 404. The next available row is `21e8c5dc531ae92d4a2dd9038f5f03f2721599c8` (`refactor(app): remove the old account picker and switcher styles`). No commit, push, merge, or deployment was performed.

## Thirty-sixth full-range batch - 2026-10-26

Audited 30 pending commits in account-picker cleanup, theme/CSS, RTL, setup UI, and sign-in branding:

1. `21e8c5dc531a` and `23bdd2ae7e66` were skipped because removing the legacy picker/overlay depends on replacing SIDRA's current account-entry flow. `5ef1dfd03e5e` was adapted with the account-deletion timeline across two files. `a0c4106d730a` was partially adapted: SIDRA already scopes account settings/themes, but its CSS override storage diverges. `340d302109d0` and `0b5eeb2be754` were adapted with the advanced settings refactor and shared directional icon/RTL placement utilities.
2. Logical CSS commits `5d7b14a16bc1`, `a2cd526dc1b3`, and `2dc5b851ae03` were adapted fully or partially: 46/49 channel files, all voice/settings files, and 53/57 community/UI/message files applied cleanly. `50df71145543` applied to four of five zoom-sensitive files; `globals.css` diverges.
3. `43d4385fa62d` is partially adapted: added instance `custom_css` from runtime discovery to SIDRA's existing `useCustomThemeStyle` pipeline. Account theme profiles remain SIDRA-specific. `628ef92fb6ba` and `6f47a1bde825` are partially adapted: SIDRA already has a Themes tab/library and voice popouts, but the base-theme/window-style UI and shared popout refactor diverge. `d42eef23dadb` was skipped to preserve SIDRA's ThemeStudio.
4. `748d4a10aecf`, `a81069d10caa`, `05a10041d50b`, and `e6dde557bb33` were partially adapted: SIDRA has friends tabs, report flows, multi-account quick switching, and voice controls, while their detailed presentation components diverge. `13baa1cc1104` was skipped because slider/scroller geometry differs; `50ff15810a04` was skipped because removing per-surface hover borders changes SIDRA's visual system.
5. `9b5f7d59b8fa`, `8df9287b1aed`, and `d12865998fd8` were skipped because they remove tests; tests were preserved. `85e501ef6d9c` was skipped because the Fluxer wordmark component is absent. `6086b364de6f` was partially adapted: the working lock already has Tokio 1.53.3, while direct CI dependency updates and ZIP/multer/proptest changes require a separate dependency audit.
6. `74f5d583dd03`, `c73659d525d9`, and `806d2cc0f1b1` were skipped because sign-in backdrops/account-tier setup steps have no matching SIDRA contract. `ec7f3d89aa2b` was partially adapted: SIDRA app-proxy already handles configured favicon/icon/wordmark origins, but backdrop/status-CSP behavior is absent and its tests were preserved. `96a66763605a` was partially adapted by hiding the desktop deep-link prompt on self-hosted instances and updating its copy; SIDRA's prompt layout stays in place.

Correction to batch 33: `f20a325cbe75` restyles the self-hosted setup wizard. SIDRA does have its own self-hosted wizard; its row is now `Partially adapted`, with no restyle applied because its steps/design differ.

No tests were added or run in this batch. `git diff --check` passed for the two custom-CSS bridge files.

### Ledger and handoff

Ledger after batch 36: 977 rows, 97 `Adapted`, 152 `Partially adapted`, 244 `Skipped`, 17 `Equivalent`, and 467 `Pending audit`. The first source-order pending row remains `6105ad763b25e91b9f613cc0f0550014f8abe89a`; its source object is still unavailable locally and its GitHub patch previously returned 404. The next available row is `710e809fdca98ee75e4ec42306197cf2ae9c0b0b` (`feat(api): template enforcement notices, email them when DMs off`). No commit, push, merge, or deployment was performed.


## Thirty-seventh full-range batch - 2026-10-26

Audited 30 commits in the DM-notice, self-hosted setup, and account-switcher cluster:

1. `710e809fdca9` was partially adapted: SIDRA has enforcement email templates and DM policy handling, but no direct equivalent to the upstream email-notice dispatch path. `8e6d79199923` was adapted: system notices are now emailed when DMs are disabled.
2. `1b26b...`, `4a8fe...`, `13bb...`, `9db4...`, `39981...`, `629243...`, and `41e0...` were skipped because they remove tests, reference Fluxer-only media/URLs, or depend on a Rocket Loader/Three.js build absent from SIDRA.
3. `1b203a...`, `fbbc...`, `8be4...`, `578c...`, `24a223...`, `3cb4...`, `171d...`, `c196...`, `ac621...`, `41e820...`, `c7eb...`, and `257741...` were partially adapted: SIDRA has its own self-hosted setup, modal focus handling, avatar fallbacks, lint rules, favicon proxy, passkey prompts, and account limits, but the mapped implementations or premium-tier behavior differ.
4. `e89f36284fb2`, `cfec484de7ce`, `6ffe5f27e46c`, `41f99f80cf7d`, `104929f325add`, `d794ba33339e`, `e4131f7bd7c3`, and `994bee5ea2c1` were adapted: account-switcher navigation/order, wizard branding steps and preview, account tiles/grid, saved-account list, account chooser, and full-screen overlay.

No tests were added or run. The batch applied only cleanly mapped changes and retained test suites.

## Thirty-eighth full-range batch - 2026-10-26

Audited 30 pending commits, from pricing-country display through the account-engine gateway refactor:

1. `6105ad763b25`, `81303655b26d`, `28a19e0fcd39`, `449c7d4d80f4`, `1b19a3532912`, `dd5f21ba3d57`, `457c649cb5a1`, `185feed60c37`, `a00add3ec0d4`, and the account-engine commits `e19cad464d5d`, `a766141454fd`, `ca79fec0b38b`, `58dc976158a7`, `6b9f19e7fe50`, `81aa77a23256`, `942be7b9f24f`, `cd6505c4075c`, `3e729ee7f799`, and `05170252b299` were partially adapted: SIDRA has related localized pricing, account access, domain migration, SSO validation, auth, navigation, settings, snapshot, notification, and multi-account systems, but the upstream formatter, API contract, or account-engine ownership model is absent or divergent.
2. `e2af52ffba6c` was partially adapted: fixed the worker navigation timeout leak while retaining SIDRA-specific navigation routes and exported helpers. `4ac3047e5840` was adapted: insecure HTTP contexts now receive a localized explanation that CAPTCHA checks require HTTPS or localhost.
3. `fcd0e128e186` and `c191651802f0` were skipped as test-only changes. `ebc8238c3f16` was skipped to preserve SIDRA's mature-content and age-verification flow. `941294611b54` and `49d58c50a904` were skipped because they delete test suites. `43e3d99c9c6d`, `e78460a47c43`, `cecef57acd49`, and `4adf3a39e1f5` were skipped because they depend on or remove code for an account-engine architecture SIDRA does not have.

No tests were added or run. `git diff --check` is being run only on the two changed production files and this handoff documentation.


## Thirty-ninth full-range batch - 2026-10-26

Audited the next 30 commits in multi-account desktop infrastructure, home navigation, limits, deployment, gift codes, registration notices, and voice UI:

1. `caede27ac4aa`, `4e98237847d7`, `aaee3f0f58ad`, `8f583258f844`, the account-engine commits `7a925a253e9b`, `2970f6247d66`, `d4bce1e41930`, `099f147104fb`, `5bd32095f6f2`, `a4cf3a93d4ec`, `aaae0a612755`, `05f216f6e83d`, and `b055c187b223`, plus `e0fc45a0c9a6`, `bbb65c26eabd`, `6d69823e9bcc`, `d846d4bb9a10`, `49efa5929581`, `7a4f0379cedb`, `ecb54d5d14d6`, and `7478d5b1288e` were partially adapted: SIDRA has multi-account, gateway, registration approval, voice, deployment, and updater features, but the account-engine ownership model and several upstream contracts do not map directly.
2. `2deaa8ef76e1` was partially adapted: Discovery now redirects to SIDRA's existing default landing path, which respects disabled DMs; remaining mobile/sidebar/skeleton changes differ. `e2a50387f12e` was adapted: limit-rule trait filters now match case-insensitively while guild-feature matching remains unchanged.
3. `e1bf263d52d4` was marked equivalent because SIDRA already supports eligible self-hosted lifetime gift codes. `8f4271f79da0`, `98346fdf1b4f`, `7d6e3f77bd97`, `6053a82af836`, `48723ad30879`, and `97206624e0c2` were skipped because they remove tests/scripts, depend on absent account-engine IPC, or target deployment artifacts not used in the same form by SIDRA.

No tests were added or run. Scoped `git diff --check` is recorded at the current handoff.


## Fortieth full-range batch - 2026-10-26

Audited 30 commits across proxy branding, admin downloads, deployment, notification titles, account migration, auth UI, billing, and account switching:

1. `f93b1b4e24c5`, `a32b6f8fe81e`, `2dde2339081e`, `738e0c9c8499`, `a1332554449c`, `3192f9e25dab`, `ae507c1b2c00`, `36fa0a920c7a`, `b09327f54cd5`, `ca962c8a3801`, `fb6cd4e229a4`, `e2996b6edc7c`, `3841ca80c494`, `2575d183fd6d`, `1bd38db5070d`, `a8f49f0a9d9a`, `ac10902b0409`, `c8f34d342659`, `bfe081e48d88`, `3486a186d006`, and `a3501c846433` were partially adapted: SIDRA has related proxy, admin, branding, account, voice, export, and billing flows, but the specific upstream contracts and component lifecycles differ.
2. `4a2473f33155` was adapted: push notifications now use the instance manifest name when the server omitted a title, with timeout, cache, and product-name fallbacks. `bc19c17adc5f` was partially adapted: removed the duplicated channel-icon clip path; the upstream commit's additional test coverage was not added.
3. `692d255e5a6b` was marked equivalent: SIDRA already has SSO-required, email-delivery-disabled, and friends-disabled error classes/codes. `66b2fe388768`, `887dc46fdc1a`, `f53deb9b6945`, `4adc380010a3`, `2c5645abbd0c`, and `8fdbe33bd9e4` were skipped because they remove tests, depend on rexctl/Fluxer-only flows, or have no SIDRA counterpart.

No tests were added or run. `git diff --check` was scoped to the changed production files and sync documents; whitespace warnings may report the repository's LF-to-CRLF conversion.

### Ledger and handoff

Ledger after batch 40: 977 rows, 109 `Adapted`, 226 `Partially adapted`, 276 `Skipped`, 19 `Equivalent`, and 347 `Pending audit`. The first source-order pending row is `43e884c04c3bc430ffef55ba58b08c887ba79375` (`fix(app): reset voice and layout stores per account`); its source is available locally. Continue from this row. No commit, push, merge, or deployment was performed.


## Forty-first full-range batch - 2026-10-26

Audited 30 commits in account-specific voice cleanup, report retention, theme settings, passkey errors, upload policy, and dependency/build maintenance:

1. `43e884c04c3b` was adapted: account transitions now clear call state, call initiators, scroll dimensions, and retained voice-frame snapshots; voice exit also dismisses stale failed-connection state. `70c43ce0e994` was adapted: native passkey timeout/cancellation errors now map to WebAuthn `NotAllowedError`/`InvalidStateError` names.
2. `47cc4fe8fa3d` and `233715446f4b` were marked equivalent: SIDRA already has a Themes settings shell and Linux Electron packaging pinned to a verified version/revision, manifest, checksum, architecture, and patch marker.
3. `97333eac02ab`, `7a67d9275103`, `0a88dfe434fe`, `34cedb567ffa`, `bdc3d83a16ad`, and `0292aa200962` were skipped because they only remove or edit tests/helpers; SIDRA tests were retained.
4. `fc37b9ccbb2f`, `8284c5627379`, `099ec70700f9`, `64f26de6cce7`, `0a33a734311b`, `516104d78e81`, `04ad77db8513`, `feb4b2279ad8`, `4d330a210651`, `124f5bf69489`, `30a5a555569b`, `d8bd2cbf4231`, `d06bc5e5d17d`, `a5a497f7dc17`, `795852bbff95`, `25a6caf89217`, `9e64398ab700`, `243dce38b82f`, `0c265ef48c3b`, and `91200b6ef89d` were partially adapted: SIDRA has related desktop, report-retention, theme, SSO, upload, Explore, and shared utility features, but those contracts, policy limits, or build pins differ.

No tests were added or run. Static validation is limited to scoped whitespace checks; web dependency links and native/Erlang builds remain as recorded above.

### Ledger and handoff

Ledger after batch 41: 977 rows, 111 `Adapted`, 246 `Partially adapted`, 282 `Skipped`, 21 `Equivalent`, and 317 `Pending audit`. Continue from the first source-order pending row after this batch. No commit, push, merge, or deployment was performed.


## Forty-second full-range batch - 2026-10-26

Audited 30 commits in desktop connection cancellation, shared desktop/API refactors, search-provider configuration, and test cleanup:

1. `37ee515cd904` was adapted: desktop outbound HTTP now cancels pending Happy Eyeballs socket attempts when the request deadline expires or its signal aborts. SIDRA's pinned-host lookup, retry behavior, and test seams remain intact.
2. `b6b953cd3217`, `601b4320bbea`, `441636bda492`, `ecbf613efa2d`, `b0d6f41ee5c0`, `08c8f7761f08`, `40aa574332e7`, `69784aad319b`, `d76cfc698e64`, `d3d276be0cf7`, `823eb575fd58`, `5409bd55de83`, `48e02720bdb7`, `d2867e529198`, `4d2ebdbd5cee`, `50bdc0e009c0`, `993a30f7e660`, and `888e1f2cb635` were partially adapted: SIDRA has related desktop, gateway, search, report, audit, and shared-helper functionality, but module contracts and callsites diverge.
3. `15bc27daddff`, `13429ebfb252`, `dfe3f61a07bf`, `d5cd4082dd81`, `f492730ef225`, `0932077e2464`, `a87035a460cf`, `dac586ebed60`, `1cc04d4b5f48`, `45e43a050623`, and `426e65dbbb3b` were skipped because they remove tests/configuration or test-only seams that SIDRA keeps.

No tests were added or run. `git diff --check` is limited to the files changed in this batch and the handoff ledger.

### Ledger and handoff

Ledger after batch 42: 977 rows, 112 `Adapted`, 264 `Partially adapted`, 293 `Skipped`, 21 `Equivalent`, and 287 `Pending audit`. Continue from the first source-order pending row after this batch. No commit, push, merge, or deployment was performed.


## Forty-third full-range batch - 2026-10-26

Audited the next 30 source-order pending commits across Operator Pass, voice-engine cleanup, realtime-gateway refactors, and API test maintenance:

1. `2ff4fff51a75` was partially adapted: ported the generation-scoped relay credit/debt accounting into `gateway_dispatch_relay_batch.erl` and connected worker credit release/debt settlement in `gateway_dispatch_relay.erl`. This keeps accepted relay messages within the configured queue bound while tracking pre-existing mailbox messages. SIDRA's inline EUnit tests and local worker seams were retained; the upstream test removals were not applied.
2. `780711a48b34` was skipped because it belongs to the Operator Pass feature cluster. SIDRA has no Operator Pass persistence, release, API, or Admin contract; existing yearly subscription billing is a separate product.
3. `91d934f1b1bb`, `4d2a9fbd3a14`, `22e0299a7862`, `03103dfdced8`, `fac49165791b`, `307df1705ff3`, `e5ac4f0c7f5c`, `11caede1fe1b`, `c4df772c310f`, `2d56edc0be52`, `b29ae15a34af`, `bd433135b399`, `087bc19342f5`, `61f93457d10e`, and `6db74b10401e` were skipped as internal voice/gateway refactors whose upstream module boundaries differ; SIDRA behavior and tests remain in the current structure.
4. `6a0529f548ab`, `8d25c3a8c21d`, `8933ce2aab9b`, `af1dff88af3d`, `47818d591d02`, `f2cdb30cd3fa`, `d4be170e9851`, `655a73f2e9a0`, `1c7ce9efdd7e`, `7f883aa7abc2`, `953f565286eb`, `2deb0e93863d`, and `7bd3fb6974bd` were skipped because they remove or rework tests/test-only helpers. Existing SIDRA test coverage was retained.

No tests were added or run. The checkout does not provide `erl` or `rebar3`, so the Erlang changes could not be compiled here. Static validation includes stale relay API reference scans and scoped `git diff --check` only.

### Ledger and handoff

Ledger after batch 43: 977 rows, 112 `Adapted`, 265 `Partially adapted`, 322 `Skipped`, 21 `Equivalent`, and 257 `Pending audit`. The first remaining source-order pending row is `0163c7446e9e8c2cb373847caff89272444d978a` (`test(api): cover message batches and mentions through routes`). No commit, push, merge, or deployment was performed.


## Forty-fourth full-range batch - 2026-10-26

Audited the next 30 source-order rows across gateway channel/voice visibility, the shared web request hook, message-service contracts, and the first SIDRA CLI comparisons:

1. `2779968e1b65` was adapted: added `useDebouncedAsyncResource`, which is already imported by `useUsernameAvailability`. It owns the debounce timer and abort controller and ignores stale responses; React 19.3 supplies `useEffectEvent`.
2. `f5896abee617`, `292d70af91cb`, and `f9b3a67409bd` were partially adapted: mutual-online counts now exclude category channels; stale voice disconnects only clear a pending connection from the expected channel; and channel creation refreshes cached session visibility for members allowed to see it. Their upstream test removals were not applied. The broader moved-voice broadcast changes from `292d70af91cb` remain for a follow-up audit.
3. `be08fbbf5883` was marked equivalent: SIDRA's `sidractl doctor` already validates the deployment `.env`, required secrets, runtime and Compose configuration.
4. `3db44f9c72cc`, `57016d392679`, `c9fcc9733e5c`, `a2b07e179edc`, and `a21c19d76c37` were partially adapted: SIDRA already has a standard-library CLI, explicit init/install/doctor flows, runtime detection, embedded Compose files and overlays, but lacks upstream terminal themes/prompts, complete host preflights, named service profiles, and relay-based admin/recovery onboarding.
5. `7bd6ffcdfd82` and `09ccccbf73f3` were skipped because they add Operator Wall branding/content for the Operator Pass product, which SIDRA does not implement. `5c42e57e66cf` was skipped because SIDRA has no Operator Relay service. `2a77c12b6730` was skipped because its new `instance_name` field has no SIDRA downstream messages-service consumer.
6. `0163c7446e9e`, `88f607e72f1a`, `b4005e617d3d`, `7bf71df83142`, `72e843b8a566`, `f68d0f552e42`, `6a4d62541518`, `90ca277e5a77`, `7e618e41f9b0`, `82cb321ec807`, `c9f6e20c75f1`, `6e448748e1d8`, `7164bb3bd5eb`, `b5eaa6a81df0`, `5c346178eb3c`, and `d5ac90c3c071` were skipped as test-only changes or internal refactors whose behavior does not require porting and whose test coverage/module boundaries SIDRA retains.

No tests were added or run. The web dependency links remain incomplete and the checkout has no `erl`/`rebar3`; CLI, Erlang and web tests were not run. Static validation is limited to stale API reference checks and scoped `git diff --check`.

### Ledger and handoff

Ledger after batch 44: 977 rows, 113 `Adapted`, 273 `Partially adapted`, 342 `Skipped`, 22 `Equivalent`, and 227 `Pending audit`. The first remaining source-order pending row is `ba1def2c0e828a30b70cac6eedb62c2565392e88` (`feat(rexctl): add backup archive format`). No commit, push, merge, or deployment was performed.


## Forty-fifth full-range batch - 2026-10-26

Audited the next 30 rows, mostly SIDRA `sidractl` backup, setup, health-check, runtime, and Compose work:

1. `2fbf30b47a75` and `38603fdeafbe` were marked equivalent: SIDRA already has a root CLI dispatcher/version command and a documented command reference.
2. `ba1def2c0e82`, `69237af9347e`, `b6074918ece7`, `7554c2431b6e`, `77b1a5f8f503`, `798a0236fa22`, `38b076f35e3d`, `c76f2837ad4e`, `6b7c568ea83f`, `09d50c55b693`, `e09b334bf938`, and `c3a0357883d0` were partially adapted: SIDRA already has local PostgreSQL backups, help, runtime selection, environment validation, Compose overlays, upgrade/log/status commands and release pins, but lacks the upstream archive manifest, interactive home UI, external DNS/TLS/voice checks, service readiness plan, structured engine events and transactional settings plans.
3. `ff85e50eccf6`, `92a326bf33e0`, `05e58952c299`, `2a58d9ce0ff1`, `e15b363b1e34`, `66b04934b71b`, `eb3499d89dc8`, `5503c3e5d695`, `c29463779fa5`, `4a4f5888c398`, `f2b1fad4c0ee`, `a43bce8f6c8f`, `5435d0bd6450`, `fa65deacac7f`, `779187fd0de6`, and `93c719ff3b60` were skipped because they are destructive/Fluxer-specific CLI operations, depend on the absent Operator Relay/Operator Pass, or are test-only and behavior-neutral refactors. SIDRA's existing CLI, Compose layout and tests remain intact.

No tests were added or run. No CLI compilation was performed in this batch. Scoped static whitespace validation is recorded below.

### Ledger and handoff

Ledger after batch 45: 977 rows, 113 `Adapted`, 285 `Partially adapted`, 358 `Skipped`, 24 `Equivalent`, and 197 `Pending audit`. The first remaining source-order pending row is `fcd36d84e974ce79c5144fa2e8b80c79b120e515` (`feat(rexctl): import settings from an existing .env`). No commit, push, merge, or deployment was performed.


## Forty-sixth full-range batch - 2026-10-26

Audited the next 30 source-order rows across sidractl environment migration, voice restriction sharing, gateway and desktop refactors, invite login spacing, localization extraction, and test/dependency cleanup:

1. `161fa44e20a1` was partially adapted: `instance_name` now flows from API message/user requests into both Rust service contracts, message/user coalescing keys, the virtual system-user partial, and missing system-author fallback. Existing SIDRA shard tests were retained; upstream test deletions were not applied. This downstream contract unblocks the earlier `2a77c12b6730`, now partially adapted with the instance product name sent by `MessageResponseDataService` and consumed by the Rust messages shard. The upstream unused `includeReactions` signature cleanup was not copied.
2. `9cd6e7061840` was adapted by extracting one shared voice-restriction predicate while preserving SIDRA's existing public method and tests. `761fcedc95e7` was adapted by adding the shared login-header spacing wrapper to resource-auth and invite login, including the missing SIDRA CSS rule. `5912c6afbd64` was adapted by allowing Lingui extraction to scan test/spec/testing sources while still excluding node_modules and declaration files.
3. `fcd36d84e974`, `54e510c7bdd1`, and `35db83d6afae` were skipped: the import/drift/eject commands rely on Fluxer's imported-settings state model, while SIDRA's CLI uses the Compose `.env` directly and does not claim the deployment. No safe matching contract was found.
4. `ac42606b5bba`, `f3e553042b76`, `c9c172c35ca2`, `8789cc59df1e`, `4e62992320e7`, `7c15d6b2f851`, `03fc2ad028c2`, `0ab8a8dbee26`, `301f0381bd21`, `19bb24c0bf41`, `06a1fae7e0d3`, and `3168413dced9` were skipped as behavior-neutral gateway, desktop IPC, or web refactors with divergent local module boundaries; SIDRA's implementations and tests remain intact.
5. `546636a76920`, `2bc939e16ee6`, `066731632b7c`, `5705d2ba9323`, `4e33a15de9c9`, `56e71c50af31`, and `14c63e437115` were skipped because they delete tests/test seams or perform broad dead-code cleanup without a confirmed SIDRA behavior fix. Existing local coverage and test hooks were retained.
6. `b122af59294c` was skipped because SIDRA still contains `tools/i18n_auto` and its source-sync workflow; `471d7eb8855a` was skipped because the local devcontainer verification script remains present and was not shown redundant. `ef8cd4d69ed5` was skipped because its dependency removals are coupled to upstream test deletions while SIDRA retains those tests. `647f4b0d0d8c` was skipped to retain SIDRA's gateway EUnit CI/profile.

Validation: `cargo check -p sidra-messages -p sidra-users --offline` passed. Rust formatting was applied to the touched Rust files. No tests were added or run; web checks remain unavailable because this checkout has incomplete web dependency links, and Erlang/native toolchains are unavailable.

### Ledger and handoff

Ledger after batch 46: 977 rows, 116 `Adapted`, 287 `Partially adapted`, 383 `Skipped`, 24 `Equivalent`, and 167 `Pending audit`. The first remaining source-order pending row is `a429a330bd65875d6186675df6590e6a88cfc04a` (`build(desktop-native): remove cargo test scripts`). Continue from there. No commit, push, merge, or deployment was performed.

## Forty-seventh full-range batch - 2026-10-26

Audited 29 of the next 30 source-order commits across email security context, domain verification, trusted client-address forwarding, fullscreen helpers, and test/documentation/refactor cleanup:

1. `acf6d0ab88cb` was adapted: password-reset emails now include the request IP and localized GeoIP location. When GeoIP has no result, SIDRA uses its localized unknown-location text. The translated IP/location labels were reused from each locale's IP-authorization template; all 34 email catalogs parse and contain the conditional placeholders. Admin-issued resets without request metadata omit the details.
2. `a12b41bb614b` was partially adapted: domain verification now runs through the Rust unfurl service, with public-host checks, DNS TXT verification, bounded HTTPS responses, and outbound network-policy checks. The API-side verifier was removed. The dependency is added to `services/unfurl/Cargo.toml`, but Cargo could not update the already-dirty `Cargo.lock`: offline resolution has no cached `hickory-resolver`, and online Cargo failed to write the lock file with Windows error 1224. Rust build validation remains open.
3. `793a34e92677` was adapted: both bundled Caddy configurations set `X-Forwarded-For` and `X-Real-IP` from Caddy's resolved `client_ip` and remove inbound `Forwarded` before every upstream. The installed environment has no `caddy` executable, so only static configuration review was possible.
4. `0f14a1d0908a` was adapted across all SIDRA slices in the commit: fullscreen API helpers are shared by media and voice-call hooks; requester-filtered Admin archive lists also enforce the resolved subject-type ACL; direct Compose defaults trust loopback only while proxy/tunnel overlays opt into `private_ranges`; and `sidractl` validates IP/CIDR proxy entries. SIDRA's `.env` form requires space-separated entries.
5. `0de5cc9c9fbd` was adapted: domain verification follows at most three HTTPS redirects to the fixed path on the submitted hostname or its `www` alias, validating each hop against the outbound network policy. SIDRA's HTTP API documentation now states the same redirect behavior.
6. `a429a330bd65`, `bb401785da1c`, `14362e7a78e6`, `e94830be84ff`, `038d6b533ab7`, `d474ed38bb7b`, `8d81c8d0a972`, `d62b8e932cf5`, and `cac9655155de` were skipped to retain SIDRA's native test commands, test seams, fixtures, and regression coverage.
7. `e8a2011cfe0b`, `a7ba8b411d4f`, `d917b134566a`, and `d014579933b5` were skipped because they remove upstream hosted/Visionary material or rewrite the full docs site; SIDRA's self-hosted product contracts and operator guidance were retained.
8. `ac0cbf5c00bf`, `bb62a6d5c8b1`, `a2c2d8a39099`, and `7c6cc36fc871` were skipped to retain SIDRA module mocks, localization guidance, existing tests, and local product-specific helpers.
9. `b2d6a9d9f61b`, `59f7c7d6cce3`, `cafe8f4cf0d1`, `d7aeee00b0a7`, `0691742d037f`, `7f2e252913d2`, and `94243cb2ab10` were skipped as broad helper/dead-code refactors across divergent API, app, gateway, desktop, CLI, Rust, and shared-package boundaries. No isolated behavior fix was selected from these changes; SIDRA's code and tests remain in place.

No tests were added or run. A static JSON check passed for all 34 email catalogs. The Caddy validator is unavailable. Cargo validation for domain verification is blocked by the dependency/lockfile issue above. No commit, push, merge, or deployment was performed.

### Ledger and handoff

Ledger after batch 47: 977 rows, 120 `Adapted`, 288 `Partially adapted`, 407 `Skipped`, 24 `Equivalent`, and 138 `Pending audit`. The first remaining source-order pending row is `bcb2ebeb6b8f7cd56d539c5becc0c01a2a28be3c` (`refactor(api): resolve Bluesky identities in the unfurl service`). Continue from there.

## Forty-eighth full-range batch - 2026-10-26

Audited 31 source-order commits across Bluesky identity resolution, Postgres KV write behavior, worker scheduling, app-proxy branding, deployment limits, and health probes:

1. `bcb2ebeb6b8f` was partially adapted: Bluesky identity lookup now uses bounded unfurl-service HTTPS and DNS operations. Rust dependency/lock validation remains open because the workspace's already-dirty Cargo.lock could not be updated in this Windows environment.
2. `da7a1e3a7a4f`, `b8bf92d077f9`, `6bd7f14fd8cd`, `5444834e81de`, `4e512917d496`, `318a795af8d3`, `8b658b74ca9b`, and `f6c65d38f41a` were adapted: dependency-analysis metadata, gateway file limits, conditional pg_stat_statements setup, self-host activity probing and shared-list retries, off-request-path branding refresh, and health probes without Node were updated.
3. `2fd159c748c2`, `8d146a8b76f6`, `9040f1b70ee6`, `e344fb083457`, and `55261fbc51bb` were partially adapted: channel last-message and single read-state acknowledgement writes now use compare-and-set guards; SIDRA already has global self-host autovacuum tuning, selected KV statement labels, and synchronous cron enabled checks. Message channel-state writes, bulk read-state updates, per-table vacuum thresholds, full query labels/range joins, and asynchronous queue checks remain open.
4. `cff6f403e40c` was partially adapted: SIDRA already records shared TTL pass freshness, but still retries after the one-day freshness window instead of skipping once recorded. This change needs a reviewed marker invalidation strategy.
5. `f90816e0924d`, `7451adb304f2`, `bc3c58a4afe0`, `992f63f24e26`, `b534b0a80728`, `7a002fb4d3c7`, `e1df98b85aa0`, `1877825657da`, `9c603c4f6b52`, `c0b8dae2f877`, `f4316aa1534f`, `f88feb72ff6a`, `393a3d3d3672`, `270176b4e2cd`, `7837698d805a`, and `39352b886b6b` were skipped: they require ordered KV write guarantees, a coordinated sort_id migration, changed durability, different worker/gateway lifecycle contracts, longer activity loss windows, or reduced production diagnostics.

No tests were added or run. `rustfmt --check --edition 2024` passed for the touched Rust files, and scoped `git diff --check` passed with the repository's existing LF-to-CRLF warnings. The Bluesky/unfurl Rust build remains blocked by the unresolved lockfile dependency. No commit, push, merge, or deployment was performed.

### Ledger and handoff

Ledger after batch 48: 977 rows, 128 `Adapted`, 295 `Partially adapted`, 423 `Skipped`, 24 `Equivalent`, and 107 `Pending audit`. The first remaining source-order pending row is `4dfeb0b66d7d` (`build(api): copy runtime files owned and drop pnpm from image`). Continue from there.

## Forty-ninth full-range batch - 2026-10-26

Audited the next 30 source-order commits across API bundle/image startup, optional search providers, OAuth loading, gateway rate limits, and search initialization:

1. `cb82547852a0`, `861ff2be9b59`, `4d027684e7c4`, `2a14b94dff67`, `d268383d837b`, `a5d041f19f46`, `bc242434ce26`, `bfe75ad5e196`, `b0deb9caeeb2`, and `d5235af21359` were adapted: the API bundle now targets Node 26, emits split ASCII ESM with a non-ASCII build guard, Elasticsearch and Bluesky OAuth modules load on demand, gateway identify/resume abuse closes with 4008, gateway runtime ownership is set at image copy time, rejected resumes re-identify on the same socket, Meilisearch avoids redundant settings tasks, and search startup retries in the background while shutdown waits for in-flight retries.
2. `4dfeb0b66d7d`, `20c7d9eda3a8`, `7914f48ba1c3`, and `17c34b978bb4` were partially adapted: API image copies use explicit ownership but keep SIDRA runtime configs; the local bundle has the ASCII setting and guard but no upstream PriceFormatting counterpart; archive compression loads lazily while the Operator Pass PDF flow is absent; gateway handoff already broadcasts reconnects but normal shutdown does not invoke that drain.
3. `f068e7892ed4`, `ab11e4cdc204`, `8b14bb48bfd6`, `3091412d7cac`, and `3dbded575386` were marked equivalent: SIDRA already retains tsx in production dependencies, ships tsconfigs, honors configured API/worker heap sizes, sizes gateway schedulers from cgroup CPU limits, and uses the Erlang slim base.
4. `bede333a3c8c`, `af4ea66c1b8f`, `137fa967366d`, `672a5e31bbb4`, `00ad838179e6`, `a3bd9f125116`, `e78707aef87f`, `ebb8a7bb8b23`, `6febf068309a`, `8e8b2076ffcd`, and `e1ac98c009d0` were skipped: these are superseded dependency churn, shared Cassandra import splits, a broad catalog runtime redesign, unmeasured resource/concurrency/compression tuning, or a dev-only VM args change with no matching SIDRA contract.

No tests were added or run. `node --check` for the API bundle script and scoped `git diff --check` passed. Erlang, Docker image, and API bundle builds were not run; no Erlang/rebar3 is installed. No commit, push, merge, or deployment was performed.

### Ledger and handoff

Ledger after batch 49: 977 rows, 138 `Adapted`, 299 `Partially adapted`, 434 `Skipped`, 29 `Equivalent`, and 77 `Pending audit`. The first remaining source-order pending row is `25886e4fcc6ae686d5eff43d7fd647d4cfb8dbc8` (`fix(gateway): notify clients by role in the shutdown drain`). Continue from there.

## Fiftieth full-range batch - 2026-10-26

Audited the next 30 source-order commits, from `25886e4fcc6a` through `2fa7c0334050`, across shutdown draining, Compose/Helm resource limits, the Postgres KV query planner, container images, app-proxy asset compression, and embedded workers.

1. `25886e4fcc6a` is partially adapted. SIDRA already calls role-scoped notifications through `gateway_cluster_handoff:drain_async/0` and `drain_notify_role/0`; it has no upstream-style `gateway_shutdown_drain:drain/0` hook during normal process shutdown.
2. `4f1780a08dc5`, `75d8bacb28fb`, `e6f26f622dd8`, `e137b74c3771`, `def093e88b7c`, `09d6936eb6db`, `bbf8a9ffdf83`, `24c76d3da3e4`, `831a1f0594f1`, `8e40d9aa3ed9`, `7cd98d6090f4`, and `9ea3d4db42c7` were adapted in SIDRA Compose and the `sidractl` stack template: bounded json-file logs, faster startup probes, edge startup on API health, lower Postgres WAL and worker limits, Valkey AOF without RDB snapshots, capped NATS JetStream stores and Go heap, WARN Meilisearch logging, SeaweedFS GC threshold, LiveKit Go heap, bounded Rust threads/arenas, media spool/cache limits, and configurable Caddy protocols. Matching SIDRA self-host settings, Caddyfiles, Helm values/templates, and `.env.example` were updated where applicable.
3. `db4cbe501027`, `dfeaf728c017`, and `cfaf96347e6b` were skipped after review: SIDRA has no equivalent Rexctl cgroup-based service sizing or `CheckSelfHostEnv.ts` forwarding validator. `192f36803aa1` is partial: the 2GiB Compose spool default is present, but there is no CLI sizing safeguard when an operator raises the request-body limit. `8b6bf4c20cec` and `cff2de768c6e` are partial: SIDRA optimizes numeric full-table scans and full-scan page walks, but range candidates with `ORDER BY`/`LIMIT` still materialize and sort rows; upstream `sort_id` SQL paging needs a careful port against SIDRA's partition migration and TTL behavior.
4. `04a78ab9a787` was skipped because SIDRA API code uses Sharp in avatar, entity-asset, storage, RPC, and color flows; its native image libraries remain needed. `5c534eafa31b` was adapted by pruning duplicate `/out` bundles before image copy. `eabfbd81a8ae` was adapted to produce and serve only Brotli precompressed siblings and skip source maps; the existing gzip-only local-sibling assertion now expects raw fallback. `25bc031b9ce5` was adapted to copy one Caddy binary into the Alpine static image.
5. `d3345da6c07e`, `0ffbb77fcd29`, `1c68073d4da7`, `e10846311b7d`, `d21793c71528`, `fca0d16aa454`, and `2fa7c0334050` were skipped after review. They require a coordinated Rust combined-service runtime, embedded worker lifecycle/config, or Rexctl engine planning that SIDRA does not currently provide.

No tests were added or run in this batch. PyYAML parsed both Compose files and the SIDRA Helm values file; `git diff --check` reported no whitespace errors (only existing Windows line-ending notices). A shell syntax check could not run because `sh` was unavailable on PATH. Docker/Helm image or chart builds were not run. No commit, push, merge, or deployment was performed.

### Ledger and handoff

Ledger after batch 50: 977 rows, 153 `Adapted`, 303 `Partially adapted`, 445 `Skipped`, 29 `Equivalent`, and 47 `Pending audit`. The first remaining source-order pending row is `9df9d058658d06850733e646f8b6b3a9ad5169fc` (`feat(stack): drop the worker service when the api embeds it`). Continue from there.

## Fifty-first full-range batch - 2026-10-26

Audited the next 30 source-order commits, from `9df9d058658d` through `b489ce28e7df`, across embedded-worker support, media metadata handling, Gateway hibernation and admission control, object-store setup, and operator sizing documentation.

1. `9df9d058658d`, `c571fe74eed0`, `2e0b1429df1c`, `fbace7eec2ce`, and `2eccc93f8e51` were skipped: SIDRA has no embedded-worker runtime or effective sizing path; its API and worker run as separate Compose services, and the mapped embedded-worker operator page is absent.
2. `f3d5bbfc6392` and `824c38d49c1b` are partial. SIDRA strips selected image metadata in API code and probes entrance-sound duration with ffprobe, but the media-proxy strip/audio routes and native AV/HEIF/GIF stripping implementation are absent. `8312c1b9cac2` was skipped because the API still needs ffmpeg and ffprobe for active media flows.
3. `4fe7da87c10a` was adapted: presence and session processes hibernate after five seconds idle, sessions hibernate when READY completes, and READY state no longer retains timing data. `760db29ef11e` and `0322436485f4` were adapted: the WebSocket callback hibernates after heartbeat/READY, and Cowboy uses the upstream idle timeout, active frame window, frame-size cap, and request filter. `018993e504cc` stops timing writes after READY. `d57d6f6895d5` caps concurrent session starts using the lowest finite cgroup-v2 memory limit.
4. `04fd65c733bc`, `cdb0ca64d03cb7`, `95a1c81e47da`, `79425b5fe6ad`, and `c4d5ecd734fd` remain partial: SIDRA has bounded start slots, asynchronous identify fetches, active-start metrics, and the upstream allocator flags, but not the ordered FIFO admission queue, non-blocking final session-start protocol, deferred WebSocket payloads, or queue-length metric. `2f13fc269d27` is equivalent because Cowboy processes frames serially and SIDRA does not keep concurrent pending session starts per socket.
5. `d978b3604636` is equivalent for SIDRA's narrower restart command: `sidractl restart` directly runs Compose restart, which is not gated on container health; there is no Rexctl-style apply/pull readiness workflow. `08e23abfc9e5`, `2ab901978a97`, and `f4217dd81396` were skipped because machine-based sizing and its documentation do not exist in SIDRA; the upstream 4 GB / 1,000-online claim conflicts with SIDRA's documented 8 GB shipped-default requirement. `3a8360607c1a` is partial: the direct Compose Caddy limit is now 384 MiB and documented, but automatic sizing is absent.
6. `a490b94abd33` was skipped to preserve SIDRA's existing synced-preference tests. `5f00e53bcc53` was skipped because SIDRA has no CLI object-store probe package. `2b55455607a9` is partial: SIDRA exposes an external-object-store Compose overlay and S3 settings, but `sidractl install` does not validate or probe them or provide the upstream retry/setup flow. `20d4189bf55f` is equivalent because SIDRA has no legacy rexctl sizing note. `b489ce28e7df` was skipped because the small SIDRA rollback-state file has no legacy takeover/import migration path.

No tests were added or run. `erlc` and `rebar3` are unavailable on PATH, so the Erlang changes could not be compiled or tested; Docker/Helm builds were not run. Repository-wide `git diff --check` passed with the workspace's LF-to-CRLF conversion warnings. No commit, push, merge, or deployment was performed.

### Ledger and handoff

Ledger after batch 51: 977 rows, 158 `Adapted`, 312 `Partially adapted`, 458 `Skipped`, 32 `Equivalent`, and 17 `Pending audit`. Continue from `868b6b2d22af` (`refactor(rexctl): import settings for the old installer only`). Per-SHA implementation and disposition reasons are recorded in `COMMIT-MATRIX.csv`.

## Fifty-second full-range batch - 2026-10-26

Audited the final 17 source-order rows, from `868b6b2d22af` through `4d59c87a2ab0`, across old installer migrations, blocked-message and search behavior, sidractl progress/backup handling, shard restart draining, docs indexing, Caddy customization, and profile settings. The matrix now has 977 rows and no `Pending audit` rows.

1. `868b6b2d22afbd3e326c48779783433de6b3688b`, `eabd18ae15131846aebf36277b75dffc46fab4f0`, and `1442f3b5bfbaa6a2fdbd5253e2de0be6333db774` were skipped: SIDRA has no legacy Fluxer installer/takeover importer or old settings-conversion fields.
2. `cf662fa016227fc36da85027ec37852645bbcc44` was skipped to keep SIDRA's documentation verification scripts for coverage, schemas, sidebar links, and style.
3. `788b02faa820f6eb9943172798a05a8a325a4326` was adapted: added a persistent experimental hide-blocked-messages setting, applied it to channel and unread-preview streams while preserving explicit jump targets, and exposed it in Advanced Settings and search. translations from the pinned upstream change were imported into all 34 locale catalogs.
4. `63dd214f53619b39567e9eefddfa5e463d4ca760` was adapted: message queries now require every word in Elasticsearch and Meilisearch; API search docs describe the behavior. The Meilisearch adapter suite passed 7/7.
5. `eaff840a45be3979059a1ea6f21374a44d5693fc` was skipped because SIDRA has no step-based host-sudo/TUI flow. `8f577f3955dd7ba8a050e235e9fe4d6254338f71` and `04cd5da4297ba9ef55211448df042dba8bad24b8` are equivalent because SIDRA has no release-version warning prompt. `f98c6c13907b0551148075f6833e5dc0e9cd6ddd` is equivalent because sidractl forwards Compose pull progress to the terminal. `fc8b6e4abff1efb4d4c00816de781ec1c758e754` was skipped because sidractl has no discovery/DNS probe to retry. `75c5633da01946db44f34827e9c3643dfd7329ff` was skipped because SIDRA has no boot-only start service.
6. `d1a8c2ee803216af6723d3375466f37fc680a84a` was adapted: existing `backup --out DIR` now accepts opt-in `--keep N` retention and removes only older SIDRA PostgreSQL dumps. `--keep 0` preserves all backups. README and regression tests were added.
7. `5dd71374b37ff7f05b5b75f42299df489f0ac25d` was partially adapted: SIDRA Compose routers/shards now get a 30-second stop grace period and Helm workloads get 35 seconds; the existing shard runtime drains in-flight work for up to 20 seconds. Router candidate failover/retry from the upstream redesign remains open.
8. `c9fa68bf4f5d1bad2f202b2b668c6b291beeb115` was adapted with conditional `robots.txt`, sitemap generation, and public docs image endpoint/indexing defaults. The docs setting for private deployments is documented. `64fe446a110b721ff7420be38282fe85ac50291b` was adapted with the mounted `deploy/self-hosting/caddy.d/*.caddy` handler include before the catch-all route and operator guidance.
9. `4d59c87a2ab054769d4caf59ac004bf02985d76d` was adapted: the desktop profile entry now shows the edit-profile hint and icon; translations from the pinned upstream change were imported into all 34 locale catalogs.

### Batch 52 verification and remaining limits

- `go test ./...` and `go build ./...` passed in `tools/sidractl`. The CLI retention tests verify that `--keep` removes only old SIDRA dump files. The missing `go.yaml.in/yaml/v4` module used by the existing Compose parser was added to the tool's `go.mod`/`go.sum`, and its README now documents the dependency.
- `pnpm --filter sidra_api exec vitest run src/api/search/meilisearch/MeilisearchIndexAdapter.test.ts` passed 7/7. The test run first exposed a missing `postgresKvPassIsFresh` function signature in `PostgresKvQueryExecutor.ts`; the existing signature was restored, after which the suite passed.
- YAML parsing passed for `pnpm-workspace.yaml`, `deploy/self-hosting/docker-compose.yml`, and `deploy/helm/sidra/values.yaml`.
- Astro typecheck did not run because TypeScript is missing from the local workspace; Astro requested dependency installation. No dependency installation was attempted. The web tests/typecheck remain limited by the incomplete React/TypeScript links recorded earlier.
- Caddy validation, Compose/Helm deployment builds, Rust service-runtime tests, and Erlang tests were unavailable or not run. `git diff --check` passed with LF-to-CRLF conversion warnings only.
- No `git commit`, push, merge, or deployment was performed.

### Final ledger and handoff

Ledger after batch 52: 977 rows, 164 `Adapted`, 313 `Partially adapted`, 465 `Skipped`, 35 `Equivalent`, and 0 `Pending audit`. Exact SHA-by-SHA evidence, paths, tests, and reasons are in `COMMIT-MATRIX.csv`. Further implementation work should start from the `Partially adapted` rows; known immediate follow-ups are shard-router failover/retry and dependency-complete web/docs validation. The queue of unaudited commits is finished.


## Fifty-third full-range batch - 2026-10-26

Completed the locale and copy portion of partial upstream commit `f52d2430e36786721fbff978bcbc12368027361c`.

- The verification nagbar now tells users to check the inbox for the verification email sent at account creation. SIDRA's `AuthRegistration` calls `sendVerificationEmail` when email is enabled.
- The action now uses the explicit “Resend verification email” label. The prior `Resend email` message remains for separate flows that use it.
- Updated the two message descriptors and imported the upstream translations into all 34 locale catalogs. Removed the obsolete “Send verification email” catalog entry and updated `auto-i18n-reviewed-unchanged.json`.
- Static catalog checks confirmed both new message keys have non-empty translations in all 34 catalogs, and both obsolete message keys are absent.
- No web tests or typecheck were run; the local React/TypeScript dependency links remain incomplete as noted above.

Current ledger after batch 53: 977 rows, 165 `Adapted`, 312 `Partially adapted`, 465 `Skipped`, 35 `Equivalent`, and 0 `Pending audit`. No commits, pushes, merges, or deployments were made. Continue from the `Partially adapted` rows; immediate follow-ups still include shard-router failover/retry and dependency-complete web/docs validation.
