# Progress — 2026-10-29

## Completed

- Read the SIDRA fast-iteration instructions and reviewed the October 25, 26, and 28 upstream-sync records.
- Confirmed the requested Fluxer range contains exactly 14 commits and fetched the pinned target into `FETCH_HEAD`; the working branch was not changed.
- Captured branch `7`, starting HEAD `28ee1dbe3b301a60550435402a772bb23c4f6b82`, and preserved the pre-existing staged fast-iteration guide.
- Changed generated invite endpoints to the configured host root. New vanity links no longer add `/invite/`; legacy `/invite/:code` remains accepted. Updated operator/discovery documentation.
- Added direct invite routing support, path/worker handling, and reserved vanity-code validation to avoid collisions with application routes.
- Focused invite tests: 21 passed. Config endpoint derivation: 8 passed. Schema package suite: 801 passed. Instance-bootstrap network-origin checks: 8 passed.
- Verified the local discovery document now advertises `invite: http://localhost:8088`; both `/CFDwtKg` and legacy `/invite/CFDwtKg` return the app shell (HTTP 200).
- `pnpm dev:status`: API, Gateway, SIDRA web, Admin UI/backend, and Profile health checks returned HTTP 200; frontend sync/HMR remains active.
- Audited PR #3670: SIDRA's rejection policy marks the account with a server-managed `registration_rejected` trait and denies login/session/recovery. Automatic deletion would change this policy and skip the current deletion pipeline, so it is not applicable without a separately approved policy change. Registration and Admin review tests: 19 passed.
- Adapted PR #3671 in SIDRA's existing Stripe reconciliation: fully returned invoices (full charge refunds, full post-payment credit notes, or full lost disputes) no longer extend canceled Premium. Partial refunds, credits, and disputes remain eligible per SIDRA's existing full-refund policy. Focused reconciliation/policy tests: 30 passed; Stripe refund/dispute/subscription/invoice and gift subscription tests: 97 passed.
- Adapted PR #3673 in SIDRA's voice layout: switching back to grid clears pinned state, participant controls respect hidden metadata, and focused fullscreen content starts below the visible member row. Focused voice tests: 3 passed.
- Adapted the applicable self-hosting CLI fixes from PRs #3679 and #3680: successful installs are remembered per OS account, `sidractl use [FOLDER]` selects/shows the default, and Compose receives the deployment directory as `PWD`. The default registry is atomic and owner-only, and does not modify the deployment directory. `go test ./...` in `tools/sidractl` passed.
- Audited PRs #3674, #3675, #3677, and #3678 against SIDRA's separate `sidractl` and direct-Compose architecture. Its `config` surface only validates existing operator files; no rexctl named setting registry, config edit commands, generated Compose templates, or Admin API error renderer exists. `SIDRA_SSO_ALLOW_PRIVATE_ADDRESSES` is already exposed through config/env/Compose. The existing `sidractl` docs are accurate, and adopting upstream generated-file layout would risk operator customizations; each is recorded as not applicable with evidence.
- Audited PR #3682: SIDRA has no upstream-style identifier-first email login flow. The similar username/CAPTCHA test uses relative 15-minute and one-hour rate-limit buckets, not the upstream test's fixed ten-minute lookup window, so no timing patch was applied.
- Adapted PR #3681: added the disabled-by-default `sso.username_from_provider` setting, limited it to username sign-in mode, read provider `preferred_username` for new and linked SSO users, and preserved the current name if a provider name is missing, blocked, or already claimed. Manual username edits are rejected server-side for linked SSO accounts while provider management is active. Successful renames reserve uniqueness, write an `sso_sync` contact-change record, update user/cache/gateway state, and reindex guild members. React Admin's existing JSON configuration and public SSO status expose the option. Focused SSO flow tests: 33 passed.
- Adapted PR #3669: networking and S3 dependencies are optional behind `http` and `s3`, with both features enabled by default. `cargo check --no-default-features` passed; `cargo test --no-default-features` passed 125 tests; default `cargo test` passed 130 tests. No speed comparison was claimed because comparable builds were not measured.
- Audited PRs #3672 and #3676. SIDRA already sends a branded donation confirmation, enables Stripe invoice creation for business one-time donations, and tells donors Stripe will send the invoice PDF. Premium receipt and reminder delivery depends on Stripe Dashboard email settings, which are outside this repository. Since the prompt explicitly forbids duplicate Stripe/SIDRA mail, platform billing receipts and scheduled notices are blocked pending review of those settings; no duplicate email path or new billing toggle was added.
- SIDRA API typecheck ran from WSL and failed with 17 existing diagnostics: an email template variable mismatch, an Admin config response mismatch, gift duration typing, Postgres query-plan issues, `UserContentService` cursor types, and an `IEmailService.send` mismatch in `BulkDeleteSelfMessagesImmediate.ts`. The Admin config mismatch points into the touched controller but is in the pre-existing `app_public.branding.custom_css` response, not the SSO update. No diagnostics referenced the new SSO username code.
- Focused checks for the new SSO setting and synchronization passed. The Rust default and no-default feature suites both passed. The configured local service health checks were 200 at baseline; final health check is recorded in `TEST-RESULTS.md`.

## Current

- The invite-root change and all 14 pinned upstream commit audits have a disposition. Applicable Premium, voice, SSO, CLI, and CI changes are adapted. Config-CLI and CAPTCHA differences are documented as not applicable with evidence.
- PRs #3672 and #3676 are blocked because safe implementation depends on Stripe Dashboard email settings outside this repository; adding parallel emails could duplicate receipts and reminders.
- The full `@sidra/config` test script has unrelated failures in Helm/Compose Caddy parity and YAML alias expansion; the changed endpoint test passed when run directly.
- Windows-local API package links do not resolve `vitest`/Stripe dependencies; the supported WSL project test runner works after source synchronization. The supported WSL API typecheck ran and reported the unrelated failures listed above.

## Final review

- All 14 commits have an explicit classification in `COMMIT-MATRIX.md`; two billing email changes remain blocked on external Stripe email configuration.
- Focused results and known environment limitations are in `TEST-RESULTS.md`.
- The final summary and required follow-up are in `FINAL-REPORT.md`.
