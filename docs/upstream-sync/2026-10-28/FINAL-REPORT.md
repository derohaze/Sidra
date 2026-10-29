# Final report — 2026-10-28

## Status

The code adaptation and the follow-up fixes for the reported 16 local defects are in the working tree. The requested definition of done is **not fully verified yet**: the full web/API typechecks have unrelated existing errors, the desktop AccountEngine IPC bridge is absent, asset import requires an isolated non-production target, visual comparisons need a running app with fixtures, Gateway EUnit is unavailable without `rebar3`, and unattended upgrades still lack an application health gate and automatic image rollback.

## Scope delivered

- Accounted for all 23 pinned upstream commits in `COMMIT-MATRIX.csv`: 19 adapted, 2 already equivalent, and 2 product-specific/not applicable with evidence.
- Added the SQLite-backed badge, avatar frame, and profile effect catalogs, non-destructive legacy assignment bridge, public/admin APIs, ACL/audit coverage, asset validation, dynamic client catalogs/renderers, and three React Admin sections.
- Added a dry-run-first importer and source manifest for 46 media files. Source hashes are verified; no asset upload or production data operation occurred.
- Adapted the applicable voice, gateway, messaging, app, ActivityPub/unfurl, sidractl, and Zstandard behavior, with CI updates.
- Preserved the existing React Admin, SIDRA branding, trusted built-in renderers, original files, and legacy selection records.
- Corrected account-gate/login/runtime fallback behavior, theme ordering and Quick CSS routing, premium flag serialization/removal, persistence recovery, gift retry idempotency, Windows desktop source/build/port handling, profile-frame media/entitlement behavior, and the Admin dev bind default. See the additional repair pass in `PROGRESS.md` and `TEST-RESULTS.md` for exact local checks.

## Verification

Focused profile, API, Admin, web, Rust, Go, OpenAPI, asset inventory, formatting, diff, and follow-up repair checks passed as recorded in `TEST-RESULTS.md`. The Admin UI typecheck passes. Full web typecheck and API typecheck remain blocked by unrelated existing/staged errors; one existing InstanceSnapshotStore test fixture is out of sync with the branding schema. No missing AccountEngine desktop bridge is represented as implemented.

## Remaining verification

1. Run the importer against a disposable non-production SIDRA instance and verify each destination hash and record-level assignment/selection equivalence.
2. Capture matching before/after screenshots for profiles, badges, frames, effects, pickers, and Admin views.
3. Run Gateway EUnit and remaining supported workspace/deployment checks in an environment with the required tools.
4. Add health-gated automatic rollback before treating scheduled upgrades as fully protected.
5. Implement and test the AccountEngine desktop preload/main IPC bridge before claiming cross-process account-engine availability.

## Safety and recovery

Original local HEAD was `ae63e312a3260c60d3a5250b124e1b38153500ca` on branch `6`. No production database or object store was accessed. No commit, push, deployment, or release occurred. Source rollback is a code revert; after any future target import, restore its pre-import online SQLite backup if metadata recovery is required. Original artwork remains available.
