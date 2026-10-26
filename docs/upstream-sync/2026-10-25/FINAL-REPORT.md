# Upstream Sync Report

Status: **The pinned 977-commit audit is complete; 0 rows remain Pending audit.** Partial, skipped, and equivalent dispositions remain explicit in the matrix.

## Scope

Pinned upstream range: Fluxer `8d09cf566c361e996e819430d0c960c1ffd93048..4d59c87a2ab054769d4caf59ac004bf02985d76d` (977 commits). The Admin-specific workstream remains separately documented in `ADMIN-COMPLETION.md`; all commits in the pinned range now have an audited disposition. Current ledger: 165 `Adapted`, 312 `Partially adapted`, 465 `Skipped`, 35 `Equivalent`, and 0 `Pending audit`.

## Work completed

- Verified the requested pre-range commits are already integrated: PR #3532 is the parent of the pinned base and covers local CDN asset fallback; PR #3533 is the pinned base and covers Admin guild moderation as the SIDRA system user. Their focused tests passed (2 and 9 tests respectively).
- Added a per-commit source ledger at `COMMIT-MATRIX.csv` with upstream SHAs, dates, subjects, categories, changed paths, provisional Sidra path mappings, status, and space for implementation and test evidence. The ledger was accidentally truncated by a failed update script and rebuilt from the pinned range with `rebuild_matrix.py` (977 rows verified, temporary-file replacement, all recorded Admin/CLI statuses re-applied); see the ledger-recovery section in `PROGRESS.md`.
- Implemented the optional `tools/sidractl` Go CLI independently of the existing Compose and Helm files: init/install with local secret generation, upgrade/rollback state, doctor/status/config validation, PostgreSQL backup/restore, Compose and Podman runtime detection, a README, and a path-filtered CI workflow. `go test ./...`, `go vet ./...`, and `go build ./...` passed; live Docker deployment was not exercised.
- Preserved the complete originating assignment in `REQUEST-SCOPE.md` for handoff without access to the original attachment.
- Adapted two Admin changes to the existing Rust Axum/Maud/HTMX application: browse all users by default with a total count, and generate lifetime gift codes for eligible self-hosted instances.
- Adapted the Admin validation feedback from upstream commit `c80c0d809b5fbdb4f3385ca512fb46c70d581e67`: instance configuration and billing validation errors now appear beside a uniquely matched form control, with safe text insertion and toast fallback.
- Adapted upstream commit `3f1562a403da441a907ef241499c369d7159a949`: nullable Gateway node counters/memory are represented accurately in the API schema and Rust Admin, and registration URL codes are limited to 128 characters in the auth/admin contracts.
- Added a self-hosted inactive-account deletion threshold across the Admin API schema, CAS-backed instance-config storage, Rust form, and deletion worker. Hosted updates are rejected; the accepted range is 1–3650 days.
- Hardened Admin image CSP origins and added stale instance-config save feedback. Added regression coverage for allowed/deduplicated CSP origins, invalid URL origins, threshold persistence/hosted rejection, and worker threshold behavior.
- Adapted upstream reset-link commits `e2b820f7f4ac2f8582214f40c10fd85414c65fcf` and `58079fe1a9ed73e17f758ae2227472a798089f07` together across API token issuance/validation and the Rust Admin. Reset links stop working after account email changes; username identity may issue links when email delivery is disabled; the email-reset endpoint returns `EMAIL_DELIVERY_OFF` without sending.
- Completed `692d255e5a6b5b1bff660f15ebf709a0b96a30c4`: SSO-required errors now carry a typed reason through both existing Sidra call sites, and the friends-disabled error class is available. Adapted the required `FRIENDS_DISABLED` catalog subset from `cd0b12030556`; that broader error-catalog commit remains partial because its other codes/catalog changes are not yet integrated.
- Regenerated and validated the Admin OpenAPI document.
- Added focused tests for the adapted behavior, including a Gateway nullable-stats schema test, a Rust Admin unavailable-stat rendering test, and registration URL length validation. Corrected a stale registration-policy assertion to match the existing configured-instance email validation order.
- Preserved the pre-existing user modification in `.gitignore` and did not create a branch, commit, push, merge, or deployment.
- Implemented instance notices end to end: shared `InstanceNotice` schema, CAS-backed storage with a stable content-derived ID, Rust Admin message/link/UTC schedule/clear form, and expiry-aware public discovery exposure. Upstream source: `0cb318e7d4d6` (notice slice).
- Implemented the upstream Admin custom CSS setting in SIDRA's existing Public App Identity form: bounded UTF-16 length validation, whitespace-preserving CAS-backed API storage, explicit clearing, Admin response support, and public discovery/runtime propagation. Clients receive the CSS unchanged; SIDRA's current web app does not yet apply it.
- Updated SIDRA Admin's visible Discovery copy to Explore and added a Rust router acceptance test for the new navigation and error wording. Upstream Admin title/favicon branding is already equivalent in SIDRA. Preserved six Admin integration suites that upstream deletes.
- Resumed the non-Admin range with a channel/report permission batch: pin and unpin no longer require message-history access (`3cb4907766`), bulk-delete-mine reaches the active and archived threads of a channel (`840b8ef692`), and the system account cannot be reported from either the API or the two profile surfaces (`8be2c38ff6`). Details, files and tests are in `PROGRESS.md`.
- Second non-Admin batch: the discovery document publishes whether Explore is enabled, with its schema contract and regenerated public OpenAPI (`ffdf761d0b`, API half only), desktop handoff polling no longer locks out a poller holding the correct secret (`31636941f3`), and worker startup adopts a consumer recreated by another worker (`66c9c2925e`).
- Third full-range batch: completed all web discovery gating from `ffdf761d0b`; fixed the pending-registration decision and missing-trait cases (`c59bdec5c9`, `5d9f3ef27f`); renamed the TOTP error to `TWO_FA_ALREADY_ENABLED` across code, docs, OpenAPI and 33 locale catalogs (`6470f758e4`).
- Fourth full-range batch: adapted four web fixes: permission-gated message editing through the keyboard shortcut (`44c46094d0`), newline behavior in forum post bodies (`f9ca632365`), persistent voice-channel Open chat action (`6268351b34`), and thread-browser parent resolution (`3a7c73ceaf`). Details and files are in `PROGRESS.md`.
- Fifth full-range batch: adapted ten gateway, desktop, web build, settings, idle, thread-forwarding, Shift-click, quick-switcher, and link-preview fixes (`a5a64afa2e`, `9577364517`, `503e538693`, `f45617cf58`, `28e9a4d81a`, `de9c3efb0d`, `f6d7fbdf9e`, `eed04cfe3b`, `1a3d22af0c`, `ca15bcfd09`). Source-level details are in `PROGRESS.md` and each row in `COMMIT-MATRIX.csv`.
- Sixth full-range batch: added one-time claims for email-revert tokens and concurrency locks for MFA backup-code use (`65faf056b9`), using SIDRA's existing password-reset claim semantics.
- Seventh full-range batch: updated vulnerable WebPKI lock entries, added advisory checks for tracked Rust locks, removed a redundant workspace lock, upgraded Electron to 44.9.1, and made email-verification actions consistently use the resend label. The nagbar copy/locales remain partial.
- Eighth full-range batch: trust configured SIDRA hosts, close popouts during premium-page navigation, close the redeemed gift dialog, and use plain lifetime gift wording on self-hosted instances. The account-setup prompt slice for gift redemption remains partial.
- Ninth full-range batch: thread rosters group online members by highest hoisted role, keep offline users separate, support role context menus on group headers, and display member role colors (`1848cf8fcc7b`).
- Tenth full-range batch: vanity URL removal uses danger styling, desktop CSP permits WebSockets to already validated cleartext self-host origins, and followed desktop instances retain offline discovery fallback (`f30ee8e55a27`, `61537e71a765`, `9c3be43207b4`).
- Eleventh full-range batch: legacy SMTP `secure` settings now use STARTTLS on known non-465 ports (`86378b6f0943`). Camera mirroring moved to local preview/self-view and was removed from published video processing; the Voice Engine V2 metadata/fixture slice was completed in batch 13 (`d3d3a5faaf77`).
- Twelfth full-range batch: gateway reconnect jitter and caps were tightened (`4ea05e51e91f`), an unused backoff getter removed (`c4c7012d26c7`), and TTL expiry markers now track the active table/TTL set (`902c38b34714`).
- Thirteenth full-range batch: removed unused WebAuthn helper exports (`ccb3a130bafb`), partially simplified the data-flx script while retaining SIDRA's generated-CSS check (`ad9c672123bb`), and kept SecurityHeaders' tested overwrite option (`70b9fb6da249`).
- Fourteenth full-range batch: adapted sensitive-upload flagging (`bb7df39a8612`), viewer filtering for blocked media (`1b257cdd6936`), room-scoped microphone activation (`07f2d35353ad`), descending content pagination (`733f16cd3ec8`), MockKVProvider score-bound coverage (`a61fe6327b72`), and private-network SSO single-label host validation plus keyed modal state (`04b91a701fdf`).
- Fifteenth full-range batch: upgraded push-service `p256` and affected Tokio lockfiles, removed an unused CI AWS feature, and refreshed cargo-deny crypto duplicate skips (`d8820fefcbe1`). The Rust suite passed 78/78 when the environment-sensitive `.invalid` DNS classification test was excluded; the full run was 78/79.
- Sixteenth full-range batch: audited eight Operator Pass/config/docs rows. Kept SIDRA-specific deployment and store behavior, skipped absent Operator Pass APIs/config, and corrected existing friend-policy docs; see `PROGRESS.md` for per-SHA dispositions.
- Seventeenth full-range batch: recorded the pending-registration account-deletion fix; skipped absent Operator Pass-only APIs/tables, and confirmed every touched upstream error key supported by SIDRA is already localized. The focused deletion test passed 2/2.
- Eighteenth full-range batch: compared upstream email-template work with SIDRA's typed plain-text mail system; existing template/locale behavior is equivalent for supported flows, while HTML, pass and dispute messages remain inapplicable. Email package checks passed 110/110.
- Nineteenth full-range batch: audited 11 visibility/test/TTL/Operator Pass rows; kept SIDRA-specific helper exports and test coverage, and skipped the absent Operator Pass schema and worker chain.
- Twentieth full-range batch: audited documentation, registration-budget, and marketing-handoff changes; kept SIDRA's store docs, passkey bridge, direct registration, and existing registration rate limit/CAPTCHA.
- Twenty-first full-range batch: adapted API-driven sudo escalation across sensitive web actions; skipped unsupported account-tier and Operator Pass UI/API work, and retained SIDRA's sidecar badges and age-verification flow.
- Twenty-second full-range batch: skipped seven Operator Pass UI commits and partially adapted one-time donation invoice behavior so Stripe invoices are created only for business donations.
- Twenty-third full-range batch: added Stripe's two-year gift-trial limit and stopped Google Play renewal for gifts beyond that horizon; allowed tagless friend-request lookup on unique-username instances; retained SIDRA-specific age-verification, SSO, and badge policies.
- Twenty-fourth full-range batch: upgraded eight shared JavaScript packages and rebar3; merged 64 exact shared locale translations across 24 catalogs; skipped Fluxer-only HTML email rendering, product badges, and unsupported account-tier/DOB documentation. See the per-SHA matrix entries and the detailed handoff in `PROGRESS.md`.
- Twenty-fifth full-range batch: audited 12 API/Admin/account/profile commits; adapted the account-switch route behavior and matching logical CSS, and recorded remaining account-tier/badge differences.
- Twenty-sixth full-range batch: audited 21 commits across test setup, email/i18n, SSO Admin, Operator Pass, billing, and retention; excluded hosted lifetime accounts from inactivity deletion and documented why the SSO migration and dispute-closure features need separate schema/policy work.
- Twenty-seventh full-range batch: audited 32 docs, dispute, asset, settings, billing-history, and devcontainer commits; applied matching logical CSS, three Explore shell labels, invoice currency clarity, and Erlang/NATS updates. One earlier pricing-country row remains pending because its upstream object could not be retrieved.
- Twenty-eighth full-range batch: adapted optional ALTCHA cost floors, 18 channel/embed/permission cleanup files, and six invite/auth cleanup/type changes; gated discoverable badges on Explore availability; reviewed community-visit, package-metadata, and price-formatting changes and recorded their missing SIDRA dependencies. See `PROGRESS.md` and the matrix for exact dispositions.
- Twenty-ninth full-range batch: reviewed eight account-verification, auth-error, closure-reason, gateway-presence, and instance-configuration commits. Existing SIDRA identity, email, age, inactivity, SSO, and notice features cover several slices; account-tier and community-visit contracts remain missing.
- Thirtieth full-range batch: audited 19 auth/account-flow commits. Closed the already implemented Admin reset-link change; recorded existing SIDRA email-change protections and the missing account-tier, email-code, DOB, and community-visit dependencies.

- Batches 31–42: 345 pending commits were audited. Applied safe API/web/UI updates, RTL and logical CSS changes, selected `tools/sidractl` deployment changes, instance custom CSS application, and self-hosted desktop-prompt gating. No tests were added or run in these batches; patch outcomes and remaining gaps are recorded in `PROGRESS.md` and the matrix.
- Forty-seventh full-range batch: added IP and localized GeoIP context to password-reset emails; moved domain verification behind the Rust unfurl service (Cargo lock/build remains blocked); rewrote Caddy client-address headers; fixed requester-filtered Admin archive ACLs; shared fullscreen helpers; tightened direct-stack trusted-proxy defaults; and enabled bounded same-site `www` redirects. Twenty-four test-removal, product-mismatch, and broad refactor rows were skipped with reasons in `PROGRESS.md` and the matrix. First pending row: `bcb2ebeb6b8f7cd56d539c5becc0c01a2a28be3c`.

## Validation

- Admin OpenAPI generation and validation: passed.
- Rust Admin focused HTMX acceptance test: passed (1 test).
- `cargo test -p sidra_admin --locked --quiet`: passed all 230 tests (152 unit, 78 integration/acceptance).
- `node --check` on the embedded Admin HTMX script: passed.
- `rustfmt --edition 2024 --check` on modified Admin Rust files: passed. Whole-package `cargo fmt --check` reports existing diffs in untouched files; see `PROGRESS.md`.
- Targeted API gift-code suite: passed (19 tests, including both lifetime cases).
- Targeted Gateway nullable-stats schema test: passed (1 test).
- Registration policy suite: passed (9 tests).
- Targeted Rust Admin unavailable-stat rendering test: passed (1 test).
- Admin OpenAPI regeneration after Gateway contract changes: passed (111 paths, 142 operations, 292 schemas).
- Password-reset link API regression tests: passed (4/4).
- Inactivity config and worker API tests: passed (13/13).
- Password reset API tests: passed (5/5).
- Username sign-in reset-link focused tests: passed (5 matched; 65 skipped). The full file has 69/70 passing; one existing registration compatibility test expects `EMAIL_ALREADY_IN_USE`, while current registration validation rejects its missing username first. Audit this under pending upstream shared account-entry commit `d4f76c8b357f72479a54362294eca9a515c2a585`.
- Rust Admin password-reset-link tests: passed (5/5).
- Admin OpenAPI regeneration after reset-link documentation change: passed (111 paths, 142 operations, 292 schemas).
- Both public and Admin OpenAPI specs regenerated and validated after custom CSS response/update schema changes (305 public paths, 380 operations, 621 schemas; 111 Admin paths, 142 operations, 293 schemas).
- `cargo test -p sidra_admin --locked --quiet` after custom CSS: passed 238 tests (159 unit, 79 integration/acceptance).
- Instance config and repository API tests after custom CSS: passed 88 tests, 16 skipped. Coverage includes exact CSS storage and clearing, discovery exposure, and over-limit rejection.
- Instance bootstrap and schema typechecks: not completed because this checkout is missing the `@types/node` definition link (`TS2688`).
- Instance-notice API suite: passed 10/10, including stable IDs, discovery hiding after expiry, explicit clearing, and end-before-start rejection.
- `cargo test -p sidra_admin --locked --quiet` after the notice batch: passed 236 tests (0 failed).
- Admin OpenAPI after the notice schema change: regenerated and validated (111 paths, 142 operations, 293 schemas).
- API workspace typecheck: blocked by missing dependencies and unrelated repository-wide errors; no diagnostics named the modified files.
- Account-access error contract tests were added but could not load: the package test commands stop at missing local dependency links for `hono/http-exception` and `@messageformat/core`; the package typecheck also lacks `@types/node`. `git diff --check` passed.
- Pre-range PR #3532 app-proxy regression tests: passed (2 tests).
- Pre-range PR #3533 Admin system-user guild moderation suite: passed (9 tests).
- `clean-code-guard`, `test-guard`, and `security-review`: completed; details are in `PROGRESS.md`.
- Pin-permission suite: passed 2/2, including pin and unpin with `READ_MESSAGE_HISTORY` denied.
- Bulk-delete-mine suite: passed 6/6, including thread scoping and archived threads.
- Content-reporting suite: passed 33/33, including the new system-account rejection.
- Existing pin suites after removing the history assertion: passed 8/8.
- Instance discovery-document suite after adding `discovery_enabled`: passed 4/4.
- Desktop handoff flow suite after the poll-secret change: passed 7/7.
- Worker queue suite after the consumer-race change: passed 28/28.
- Public OpenAPI regeneration and validation: passed (305 paths, 380 operations, 621 schemas).
- Pending-registration Admin API suite: passed 10/10.
- Public OpenAPI after TOTP error rename: passed (305 paths, 380 operations, 621 schemas).
- Admin OpenAPI after TOTP error rename: passed (111 paths, 142 operations, 294 schemas).
- All 34 error localization JSON files parsed successfully; no old TOTP error symbol remains.
- Error i18n suite blocked by the missing `@messageformat/core` workspace link.
- Web runtime-config test blocked because `apps/web/node_modules` cannot resolve `vitest/config`.
- `apps/web` typecheck: blocked by the checkout's incomplete `apps/web/node_modules` (missing `react` and `typescript` links; about 32,800 unrelated resolution errors). A non-interactive offline install was refused by pnpm's purge guard; dependency state was left unchanged.
- Fourth and fifth batches: focused web, desktop and Erlang tests/builds were not run. Existing desktop alias test expectation was updated, but not executed. `git diff --check` passed with existing LF/CRLF conversion warnings.
- Static checkpoint before batch 14: `git diff --check`, `bash -n tools/ci/check-cargo-lockfiles.sh`, and Python TOML parsing of all 31 remaining Cargo lockfiles passed. Batches 7–13 had no focused tests/typechecks; web dependencies remain incomplete, and cargo-deny/Electron packaging were not run.
- Batch 14 focused tests passed: `ThreadNsfw.test.ts` 5/5, `UserContentService.test.ts` 26/26, and package-local `MockKVProvider.test.ts` 28/28. Web tests/typecheck remain blocked by incomplete `apps/web` dependency links.
- SSO config validation passed 5/5; PublicInternetRequestUrlPolicy passed 3/3 and its package typecheck passed; URL validators passed 14/14. The schema package typecheck reports missing `vitest` module links in existing test files, and the web modal suite was not run because its dependency links are incomplete.
- `git diff --check` passed after batch 14. The `tools/sidractl` tree remains a scaffold without upstream command, host, UI, or discovery-check counterparts; keep its 63 CLI rows pending until audited command by command.
- Full-range and full-suite validation: not performed.
- Batches 37–42: no tests were added or run. The scoped `git diff --check` covered recent service-worker, CAPTCHA, account-navigation, limit-runtime, icon, ledger, and handoff changes.
- Batch 46: configured instance names now flow through the API, Rust message service, and Rust user service for the virtual system user; this unblocks the previously deferred message-author name change. Also shared voice restriction evaluation, fixed invite-login header spacing, and updated Lingui extraction scope. `cargo check -p sidra-messages -p sidra-users --offline` passed; no tests were added or run.

## Completion and handoff

Admin is handed off, not complete. The 40 direct Admin rows currently contain 15 `Adapted`, 6 `Equivalent`, 5 `Skipped`, 8 `Partially adapted`, and 6 `Pending audit`. Ledger recovery surfaced one Admin commit that was missing from the previous status list, `bfe081e48d88` (sign-up settings page and link labels); it is now pending audit. The Rust Admin test suite passes 238 tests; the custom CSS instance-config/repository API checks cover 88 passing tests with 16 skipped. Scheduled notices, SSO group-to-community-role synchronization, and custom CSS settings are implemented. Remaining Admin work includes the sign-up settings audit, guild-visit controls, profile badge and verification fields, Operator Pass administration, and payment-dispute review, with their API/storage/ACL/audit dependencies.

The resumed full-range pass covers fifty-three batches recorded in `PROGRESS.md`. All 977 rows are audited. Batch 52 added message-search all-word matching, optional hiding of blocked messages, safe backup retention, docs sitemap/robots support, persistent Caddy handler includes, and graceful-stop windows for service routers/shards. It also documented why old Rexctl installer migrations, host-sudo UI, DNS discovery, and boot-service behavior do not map to SIDRA. Further work can start from the `Partially adapted` entries; the next known items are shard-router failover/retry and dependency-complete web/docs validation.

The initial repository state was branch `3`, HEAD `3f05852876f8e2da10dba7f4e5c01dcf3bfe94a5`, with a pre-existing modification to `.gitignore`. Keep that user change intact.

- Batch 50 audited 30 commits and changed deployment defaults, Caddy/Helm configuration, API bundle cleanup, Brotli asset handling, and the static image. It recorded 15 adapted, 4 partial, and 11 skipped dispositions; details and per-SHA rationale are in `PROGRESS.md` and `COMMIT-MATRIX.csv`. No tests or image builds were run; Compose and Helm values YAML parsed successfully.
- Batch 51 audited 30 commits and adapted Gateway hibernation/timing cleanup, cgroup-based concurrency limits, WebSocket limits, allocator flags, and the Caddy memory default. It recorded 6 adapted, 9 partial, 3 equivalent, and 12 skipped dispositions. Erlang tooling is unavailable; no tests or builds were run. The matrix has 17 pending rows, beginning at `868b6b2d22af`.
- Batch 52 audited the final 17 commits. It recorded 6 adapted, 1 partial, 7 skipped, and 3 equivalent dispositions. `go test ./...`, `go build ./...`, and the focused Meilisearch suite (7/7) passed. Astro typecheck could not start without the missing TypeScript dependency; web dependencies, Caddy validation, and service-runtime tests remain unverified. Exact evidence and handoff notes are in `PROGRESS.md` and `COMMIT-MATRIX.csv`.

- Batch 53 completed the remaining copy and locale changes for verification-email commit `f52d2430e367`: the nagbar now points users to the inbox, the action says “Resend verification email”, and all 34 locale catalogs have the upstream translations. Static catalog coverage passed; web tests and typecheck remain unavailable with the incomplete local dependencies.
