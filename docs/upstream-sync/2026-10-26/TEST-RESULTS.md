# Test results — 69-commit upstream sync

Updated: 2026-10-26

The checkout already contained 956 staged paths from the earlier sync. Results below apply to the working tree plus that staged state unless a narrower command is named. Tests were run only where they validate changed behavior or affected integration paths.

## Passed

| Area | Command/check | Result |
|---|---|---|
| API integration | Focused Vitest run in `services/api` on `SearchReindexAll.test.ts`, `InstanceController.test.ts`, `GatewayServiceMemberCursor.test.ts`, `ReadStateRepository.test.ts`, and `ChannelDataRepository.test.ts` | 5 files, **17/17 tests passed** |
| API regressions | Focused Vitest run in `services/api` on `EnforcementValidation.test.ts`, `InactivityDeletion.test.ts`, `SelfHostedPremiumRoutes.test.ts`, `AccountDeleteLargeFootprint.test.ts`, and `UserHelpers.test.ts` | 5 files, **72/72 tests passed** |
| Combined API coverage above | Both focused runs | 10 files, **89/89 tests passed** |
| `sidractl` | `go test -count=1 ./...` from `tools/sidractl` (rerun after the HTTPS/loopback credential-boundary change) | All packages passed; root and `internal/stack` have no test files |
| Desktop updater capability | `node --test src/main/ShellUpdateCapability.test.mjs` from `apps/desktop` | **11/11 tests passed** |
| Admin Rust API | `cargo check -p sidra_admin` | Passed |
| Rust service compile | `cargo check --release -p sidra-svc -p sidra-messages` | Passed |
| Rust service tests | `cargo test -p sidra-svc` | **29 tests passed** |
| OpenAPI | `pnpm openapi:generate` | Public/admin schema generation and validation passed |
| Diff hygiene | `git diff --check` | Passed; Git emitted only its LF-to-CRLF working-copy notices |

## Blocked or incomplete checks

| Area | Attempt | Result and reason |
|---|---|---|
| Media proxy | Focused test `own_url_metadata_reports_the_served_dimensions` | Could not compile in this environment: system `pkg-config` and libvips are missing. The behavior remains unverified by that native test. |
| Web app | Typecheck / focused component checks | Dependency installation is incomplete (`react`, `typescript`, and related workspace links are unavailable); typecheck reports broad module-resolution failures. Prettier is not installed, so its check could not run. |
| Gateway Erlang | Relevant gateway tests | `rebar3` is unavailable on PATH. |
| Desktop main process | Broader main-process test suite | Blocked by missing `esbuild` and the native passkey backend. The focused shell-updater test above passes. |
| Rust formatting | `rustfmt --check` / media-proxy package formatting check | Reports pre-existing formatting differences, including `services/media-proxy/src/server/media_operations/input.rs`; no repository-wide autoformat was applied. |
| Messages crate tests | `cargo test -p sidra-messages` | 92/93 passed; the remaining `attachment_urls_match_the_shared_signature_fixture` failure is unrelated to this change set. Release compilation passed. |

No blocked check is reported as passing. The web, media-proxy native, and gateway-specific behavior should be rechecked in an environment with their required dependencies before release.
