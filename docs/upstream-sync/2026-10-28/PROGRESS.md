# Progress — 2026-10-28

## Baseline and scope

- Original local HEAD: `ae63e312a3260c60d3a5250b124e1b38153500ca`, branch `6`.
- The starting tracked and untracked working tree was clean. No active merge, rebase, cherry-pick, index conflict, stash, or additional worktree was found.
- The local developer-portal design spec is a protected customization and remains intact.
- Read the October 25 and October 26 integration reports. The earlier 69-commit and 977-commit integrations were not reopened.
- Enumerated exactly 23 source commits from the requested range. The matrix records 19 adapted, 2 already equivalent, and 2 product-specific/not applicable commits.
- No production database, user SQLite database, live object store, or deployment was accessed. No commit, push, release, or deployment occurred.

## Architecture decisions

- The existing profile sidecar remains the sole authority for cosmetic catalog metadata and assignments, using `DATA_DIR/sidra.sqlite`. This is a documented transitional ownership decision; no duplicate PostgreSQL catalog was added.
- Existing badge grants are copied idempotently into the cosmetic assignment table. Existing frame/effect selection rows and timestamps are left in their existing tables.
- Original files remain in place. Dynamic catalog records and managed assets are additive; trusted legacy renderers/URLs remain as compatibility paths.
- Asset binaries use the configured SIDRA S3-compatible CDN bucket and immutable SHA-256 keys. Self-hosting config uses local SeaweedFS S3; a standalone development process needs a configured compatible storage service.

## Implementation completed

- Added SQLite catalog, asset revision, user/guild assignment, migration, seed, and validation support for 10 badges, 10 frames, and 17 effect IDs.
- Added versioned public catalog reads, ETags, guild badge lookups, admin CRUD/assignment/upload endpoints, ACLs, audit records, upload validation, and React Admin routes for Badges, Avatar Frames, and Profile Effects.
- Added client catalog loading, catalog-backed badge display and selection, and safe data-driven frame/effect rendering while retaining trusted built-in renderer code.
- Added the 46-file asset inventory/import tool. Its dry run verifies every source hash against `ASSET-MANIFEST.csv`. The actual remote import has not been run; imported hashes remain blank pending verification against a non-production API and object store.
- Adapted the 23 upstream changes across profile/admin, voice notes, gateway presence, messages, app behavior, ActivityPub/unfurl, `sidractl`, and Zstandard. See `COMMIT-MATRIX.csv` for per-commit paths and evidence.
- Updated CI to check Admin UI typechecking, tests, and build, and to verify the source cosmetic asset inventory.

## Verification and open gates

Passing focused results are recorded in `TEST-RESULTS.md`. The Admin API package typecheck still reports pre-existing errors in `EmailService.ts`, `InstanceConfigAdminController.ts`, `AdminCodeGenerationService.ts`, `PostgresKv` query tests/Executor, `UserContentService.ts`, and `BulkDeleteSelfMessagesImmediate`; it reported no errors in the changed cosmetic controller or voice tests.

The following definition-of-done checks remain open:

1. No non-production API/S3 target and admin credential were supplied, so the 46-asset upload and destination hash comparison were not run. The source files and user database were not touched.
2. Visual before/after screenshots were not captured because no app with representative fixture data was running. Pixel-level parity for the original renderers is therefore not claimed.
3. `rebar3` is unavailable in this environment, so Gateway EUnit was not run.
4. Scheduled `sidractl` upgrades back up PostgreSQL and keep manual image rollback available, but do not yet run an application health gate or automatically roll back a failed deployment. The README records this limitation.
5. Several small upstream UI behavior changes have no focused regression tests; those are identified in `COMMIT-MATRIX.csv`.
6. Full end-to-end migration, responsive/accessibility verification, and the complete deployment validation suite remain unverified.

`cargo test -p sidra-ci` passed after fixing a `PathBuf` borrow issue and updating an existing test fixture path to SIDRA's current self-hosting Compose file (130 tests passed).

## Safe resume

1. Read this file and `TEST-RESULTS.md` first; confirm the current working tree before continuing.
2. For asset migration, use an isolated non-production SIDRA instance with a disposable SQLite database and S3-compatible bucket. Take an online SQLite backup first.
3. Set `SIDRA_ADMIN_API_BASE` to that instance's Admin API base including its version prefix, set `SIDRA_ADMIN_TOKEN` in the environment, then run `python tools/dev/import-cosmetic-assets.py --apply`. The script verifies each returned SHA-256 and updates the manifest one item at a time.
4. Compare catalog definitions, assignment records, selected values, entitlement behavior, and imported hashes against the source before treating migration verification as complete.
5. Do not remove source artwork. To roll back code, revert the implementation diff; if target metadata writes occurred, restore the pre-migration SQLite backup using the documented operator procedure. Content-addressed object keys are immutable and should only be cleaned after confirming they are unreferenced.

## Additional local repair pass — 2026-10-28

- Preserved the existing staged 169-file integration change set and applied the follow-up repairs as local unstaged edits only. No branch, commit, push, deployment, or production data operation occurred.
- Fixed the reported AccountEngine compile mismatches by using the actual gateway/snapshot APIs and reducer data. Desktop runtime capability is checked without adding a type-only `accountEngine` declaration. **The desktop preload/main IPC implementation is absent, so the AccountEngine bridge and cross-process handoff are not end-to-end available; no fake IPC stub was added.**
- Aligned account gates and claim-modal callback contracts with the current user/runtime models; retained the normal login-method screen on desktop. Desktop chooses its initial API from development or packaged release configuration, with alternate-instance entry available after discovery failure.
- Corrected theme enable/reorder persistence and routed the Quick CSS shortcut to Theme Studio. Premium flag changes now serialize validated numbers separately from account flags; `PURCHASE_DISABLED` can be cleared when the API has no active enforcement owner.
- Added rollback/resume behavior for MobX stores on failed scope hydration, durable/idempotent gift redemption recovery, and Windows desktop source/dependency/build setup with fresh renderer builds. A follow-up keeps `pnpm dev` services-only and makes `pnpm dev:desktop:app` the explicit desktop launch command.
- Fixed profile-frame video remounting when any media asset changes and premium-frame entitlement checks when premium perks are disabled. Admin dev UI binds to loopback by default while retaining its explicit host override.
- Added targeted regressions for account gates, desktop login step selection, reducer activity totals, premium flag encoding, profile-frame entitlement/video updates, and launcher port/setup behavior.
- Focused current results: web repair suite 53/53 passed; gift retry suite 7/7 passed; Admin value suite 5/5 passed; Admin UI TypeScript check passed; Windows launcher helper suite passed before and after the desktop opt-in follow-up (latest run 5/5); `git diff --check` passed.
- The full `sidra_app` typecheck still exits 1 on numerous existing/staged errors in unrelated app, setup, keybinding, fixture, and UI files; it reported no errors matching AccountEngine, AccountGate, ThemeProfileCommands, ProfileFrames, Gift, EngineForeground, or BackgroundReadStateReducer. `InstanceSnapshotStore.test.ts` also has one existing fixture/schema mismatch (`custom_css`). API typecheck retains the unrelated failures listed in `TEST-RESULTS.md`.
- Remaining verification gates are unchanged: no disposable non-production API/object store was supplied for the 46-asset import, no app/fixture session was available for visual comparisons, `rebar3` is unavailable, and the AccountEngine desktop IPC bridge is not implemented in this checkout.
