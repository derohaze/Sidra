# Test results — 2026-10-28

## Passed

- `git diff --check` — exit 0; Git emitted only working-tree LF/CRLF notices.
- `cargo fmt --all -- --check` — exit 0.
- `cargo test -p sidra-unfurl` — 95 passed.
- `cargo test -p sidra-ci` — 130 passed; includes the self-hosting Compose service coverage check.
- `cargo test --manifest-path apps/web/rust/sidra_core/Cargo.toml` — 10 passed.
- `bun test services/profile/service/cosmetics-db.test.ts services/profile/service/badges-db.test.ts services/profile/service/server.test.ts` — 6 tests, 73 assertions passed.
- `pnpm --filter sidra_admin test:ui` — 8 files, 21 tests passed.
- `pnpm --filter sidra_admin exec tsc --noEmit -p ui/tsconfig.json` — passed.
- `pnpm --filter sidra_admin build:ui` — passed.
- API focused run for ActivityPub and NATS unfurl tests — 4 files, 23 tests passed.
- API focused run for custom emoji reactions, instance config, client IP middleware, and ActivityPub — 4 files, 107 tests passed.
- `pnpm --filter sidra_api test -- src/api/admin/tests/AdminRouteAclCoverage.test.ts src/api/admin/tests/VoiceAdminController.test.ts` — 2 files, 9 tests passed. Every mounted Admin route rejects unauthenticated and signed-in non-admin requests.
- `pnpm --filter sidra_app test -- src/features/platform/utils/DesktopModuleRequest.test.ts` — 1 file, 7 tests passed.
- `go test ./...` in `tools/sidractl` — all packages passed.
- `go vet ./...` and `go build ./...` in `tools/sidractl` — passed.
- `pnpm openapi:validate` — public and admin schemas passed.
- `python tools/dev/import-cosmetic-assets.py --quiet` — passed; 46 source assets matched their recorded hashes. This is a dry run and did not upload files.

## Failed or unavailable

- `pnpm --filter sidra_api typecheck` — fails on existing errors in `EmailService.ts`, `InstanceConfigAdminController.ts`, `AdminCodeGenerationService.ts`, `PostgresKv` query tests/Executor, `UserContentService.ts`, and `BulkDeleteSelfMessagesImmediate`. It reported no errors in the changed `CosmeticAdminController.ts` or voice tests.
- `rebar3 eunit` in `services/realtime-gateway` — unavailable because `rebar3` is not installed.
- Full web typecheck, full API suite, Admin lint, full responsive/accessibility suite, Docker/Helm validation, and app end-to-end tests were not completed.
- Visual before/after checks were not captured; no local app with representative fixture data was running.
- Non-production asset upload and destination hash verification were not run because no non-production Admin API, storage target, or credential was supplied.

No blocked or unavailable command is counted as passing. Focused behavior tests and outstanding per-commit test gaps are also listed in `COMMIT-MATRIX.csv`.

## Additional local repair pass — 2026-10-28

### Passed

- `pnpm --filter sidra_app test -- src/features/user/utils/AccountGates.test.ts src/features/auth/flow/auth_login_core/AuthLoginStepTypes.test.ts src/features/platform/utils/MobXPersistence.test.ts src/features/user/utils/ProfileFrames.test.ts src/features/user/components/profile_frames/ProfileFrameVideo.test.tsx src/features/gateway/transport/BackgroundReadStateReducer.test.ts` — 6 files, 53 tests passed.
- `pnpm --filter sidra_api test -- src/api/stripe/tests/StripeWebhookEdgeCases.test.ts` — 1 file, 7 tests passed, including gift redemption retries and recovery.
- `pnpm --filter sidra_admin test:ui -- src/test/admin-values.test.ts` — 1 file, 5 tests passed, including numeric premium flags and unchanged account-flag serialization.
- `pnpm --filter sidra_admin exec tsc --noEmit --project ui/tsconfig.json` — passed after declaring the shared constants workspace dependency and fixing its internal type-only import to be package-local.
- `node --test tools/dev/run-local-cargo-utils.test.mjs` — 7 tests passed for clean/setup states, missing Electron, fresh renderer builds, and default/custom Compose ports.
- `node --check tools/dev/run-local-cargo.mjs` and `node --check tools/dev/run-local-cargo-utils.mjs` — passed.
- Docker Compose configuration with custom API, Gateway, proxy, Rspack, and app-proxy ports — resolved the configured published ports successfully.
- `git diff --check` — passed; Git emitted only LF/CRLF working-copy notices.

### Failed or incomplete

- `pnpm --filter sidra_app typecheck:only` — still fails on numerous staged/existing errors outside the repair targets (including Modal types, setup imports, keybinding APIs, runtime fixtures, and message handlers). The latest run reported no errors matching AccountEngine, AccountGate, ThemeProfileCommands, ProfileFrames, Gift, EngineForeground, or BackgroundReadStateReducer.
- `pnpm --filter sidra_app test -- ... InstanceSnapshotStore.test.ts` — 70 tests passed and one existing test failed because the fixture omits `custom_css` now required by the shared branding schema. The test file was not changed in this repair pass.
- `pnpm --filter sidra_api typecheck` — remains blocked by the unrelated API type errors listed above; the focused gift retry tests pass.
- AccountEngine's desktop preload/main IPC implementation is absent. Type-only declarations were removed; runtime detection remains optional and safe, but a real desktop bridge and full account handoff need an architectural implementation before claiming end-to-end availability.
- Windows launch was verified through helper tests, syntax checks, and Compose config inspection; Docker service startup and an actual Electron launch were not run.
- Non-production asset upload/hash verification, visual comparisons, and Gateway EUnit remain unavailable for the reasons above.

### Windows desktop launch behavior follow-up

- `node --check tools/dev/run-local-cargo.mjs` and `node --check tools/dev/run-local-cargo-utils.mjs` — passed.
- `node --test tools/dev/run-local-cargo-utils.test.mjs` — 5/5 passed, including that only the explicit `desktop app` command selects the Windows shell launcher.
- `git diff --check` for the launcher changes — passed; Git reported only its LF/CRLF working-copy notice.
- Plain `pnpm dev` now runs the container development command without waiting for desktop readiness or installing/building/launching Electron. Run `pnpm dev:desktop:app` manually after the services are ready to open the Windows app. Docker startup and Electron launch were not executed during this follow-up.
