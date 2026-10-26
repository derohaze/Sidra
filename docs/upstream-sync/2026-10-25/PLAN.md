# Upstream Sync Plan

## Current goal

Resume the complete pinned Fluxer range and integrate every applicable missing behavior into SIDRA in dependency-sized batches. The previous Admin-only checkpoint is retained in `ADMIN-COMPLETION.md`; the latest user direction reopens all 977 rows. Preserve SIDRA's architecture and identity, compare source patches to current local code, add relevant regression coverage, update the ledger, and pause at a verified checkpoint for the user's next continuation. No commits, push, merge, or deploy.

The active source range remains `8d09cf566c361e996e819430d0c960c1ffd93048..4d59c87a2ab054769d4caf59ac004bf02985d76d`. Start from the existing working tree and preserve its uncommitted changes.

## Pinned source and local baseline

- Upstream repository: `https://github.com/fluxerapp/fluxer.git`
- Base commit: `8d09cf566c361e996e819430d0c960c1ffd93048`
- Target commit: `4d59c87a2ab054769d4caf59ac004bf02985d76d`
- Range size: 977 commits (`base..target`)
- Sidra checkout at start: branch `3`, HEAD `3f05852876f8e2da10dba7f4e5c01dcf3bfe94a5`
- Existing user change at start: modified `.gitignore`; preserve it.
- The local `origin` remote was not changed. Upstream commits were fetched by URL into `FETCH_HEAD`; no branch, merge, cherry-pick, commit, push, or deployment was made.

## Pre-range commits checked

The two requested pre-range commits are already represented in Sidra and are not duplicated in the 977-row range matrix. PR #3532 is the parent of the pinned base; PR #3533 is the pinned base itself:

- PR #3532, `7dfd34644860e739e6cc94e85ef7eefae2e0c609`: bundled app assets are served locally when an asset CDN is configured. Sidra has the corresponding `bundled_app_assets` selection and regression coverage in `services/app-proxy/src/routes/assets_proxy.rs`.
- PR #3533, `8d09cf566c361e996e819430d0c960c1ffd93048` (the pinned base): Admin guild kick, ban, and unban are attributed to the SIDRA system user and do not depend on that user having guild membership. Sidra has the behavior and dedicated regression coverage in `services/api/src/api/admin/controllers/GuildAdminController.ts` and `services/api/src/api/admin/tests/AdminGuildSystemModeration.test.ts`.

## Integration rules

1. Audit all 40 upstream commits that touch `fluxer_admin/`, plus only the API/schema/ACL/storage commits required by an Admin feature. Implement dependency-cohesive batches rather than one commit at a time; use the matrix as the audit ledger and record partial coverage when a source commit spans multiple features.
2. Compare each upstream change to Sidra's current implementation before adapting it. Keep existing Sidra names, branding, API conventions, and deliberate product differences.
3. Preserve the Rust Admin architecture. Do not create a React Admin dashboard.
4. Carry upstream security fixes and their regression coverage where applicable. Record skipped, replaced, or conflicting changes with a reason in the matrix.
5. Keep changes limited to the requested integration. Validate generated API contracts and the affected Rust/API surfaces.
6. Keep the worktree usable by another agent: update `PROGRESS.md`, the matrix, and `FINAL-REPORT.md` with exact next steps and command results.

## Work sequence and success criteria

Continue by dependency groups across authentication, API/schema, messages, web, gateway, media/voice, desktop, billing/Admin, infrastructure, and the optional CLI. Preserve tests removed upstream. Do not mark a row complete until its source behavior has been mapped and its applicable local implementation or equivalence has evidence. Keep expensive Rust, Erlang, and desktop build batches separate when their toolchains are required.

The source assignment and latest full-range override are recorded in `REQUEST-SCOPE.md`. The user requests a high-throughput continuation with a checkpoint after each batch. This plan is not a declaration that the integration is complete.

| Phase | Work | Success evidence | Status |
|---|---|---|---|
| 0 | Record repository state and pin source range | Baseline and source SHAs recorded; initial `.gitignore` change preserved | Complete |
| 1 | Inventory source commits, changed paths, and SIDRA counterparts | Exactly 977 source rows; every row has a reviewed local mapping and disposition | Partial: 65 adapted, 23 partial, 19 skipped, 7 equivalent, 863 pending audit |
| 2 | Complete the existing Admin checkpoint | Admin API and Rust UI behavior, ACL, audit, schema, and tests are recorded | Partial; remaining Admin items are in `ADMIN-COMPLETION.md` and `FINAL-REPORT.md` |
| 3 | Adapt the remaining full-range functionality in dependency groups | Every applicable source behavior is integrated or documented as incompatible, superseded, or blocked | In progress; thirteen full-range batches are recorded in `PROGRESS.md` |
| 4 | Run focused checks for each subsystem | Commands and results recorded; code failures are separated from environment blockers | In progress; API and OpenAPI checks passed for this batch, while web and i18n test runners are blocked by missing workspace dependencies |
| 5 | Prepare an honest completion report and handoff | `PROGRESS.md` and `FINAL-REPORT.md` state actual completion, limitations, and exact next actions | In progress |

## Matrix status values

- `Pending audit`: upstream commit not yet reviewed for Sidra applicability.
- `Adapted`: applicable behavior has a Sidra implementation; verify the row's test result before treating it as validated.
- `Equivalent`: Sidra already has equivalent behavior; add the local path and evidence.
- `Skipped`: intentionally not applied; explain why.
- `Blocked`: cannot proceed; record the concrete blocker and next action.

The initial `sidra_paths` values are a mechanical crosswalk from upstream top-level directories, not a verified file-by-file equivalence. Check those paths during commit review and correct them as needed.
