# SIDRA upstream integration plan — 2026-10-29

## Scope

Review and adapt only the 14 Fluxer commits in `7e30e95faa1246a8ebb3aa62d6514dfeb5ebf7f6..4e38842557d7231fe0a11338812141583fe88b69`. Keep SIDRA's current services, product rules, branding, and React Admin. Use the upstream commits as implementation references; do not cherry-pick them.

## Baseline

- SIDRA branch: `7`
- SIDRA HEAD: `28ee1dbe3b301a60550435402a772bb23c4f6b82`, `feat: expand admin console with cosmetic management and enhance core systems`.
- The user-provided `docs/development/agent-fast-iteration.md` is staged before this work and remains untouched.
- Invite-link changes for this request are separate uncommitted edits. Preserve both those edits and all pre-existing user work.
- Previous integration records were reviewed in `docs/upstream-sync/2026-10-25/`, `2026-10-26/`, and `2026-10-28/`.
- `pnpm dev:status` reported all six health checks at HTTP 200. The development watcher is running and syncing from the Windows checkout.

## Work sequence

1. Fix invite links to use the configured invite host root, preserve inbound `/invite/:code` links, and verify routing/configuration.
2. Audit the pinned source commits individually and fill in `COMMIT-MATRIX.md` with local equivalence, changes, and tests.
3. Integrate security and billing changes, then voice, SSO, registration review, SIDRA CLI/config, CI, and test-only changes.
4. Run focused regression tests, typechecks, generated-contract checks, and available development health checks. Record failures and environment limits without masking them.
5. Review the final diff and complete `FINAL-REPORT.md` and `TEST-RESULTS.md`.

## Constraints

- No reset, commit, push, merge, production operation, or database mutation.
- Keep changes minimal and scoped to requested behavior.
- Use SIDRA's existing authorization, audit, localization, and data handling.
- Preserve compatibility unless the upstream change is an intentional security correction.
- Do not copy Fluxer branding or replace SIDRA UI components.
