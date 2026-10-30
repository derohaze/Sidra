# Verification results — 2026-10-30

Tests were run against the local SIDRA source synchronized by the managed WSL development workflow. No production service was used.

## Passing focused checks

| Area | Command / check | Result |
|---|---|---|
| SMTP and asset policy | `pnpm --filter @sidra/constants exec vitest run src/SmtpConstants.test.ts src/AssetFormatPolicyRoleIcon.test.ts` | 6 tests passed (5 SMTP, 1 role-icon policy) |
| Role request schemas | `pnpm --filter @sidra/schema exec vitest run src/domains/tests/GuildRequestSchemas.test.ts` | 12 tests passed |
| Profile badge capacity | `bun test services/profile/service/cosmetics-db.test.ts services/profile/service/server.test.ts` | 6 tests passed, 72 assertions |
| Role icon API and deletion queue | `pnpm exec vitest run src/api/guild/tests/GuildRoleIcons.test.ts src/api/worker/tests/ProcessAssetDeletionQueue.test.ts` from `services/api` | 6 tests passed |
| SSO/authentication | Focused `SsoFlow.test.ts`, `SsoUtils.test.ts`, and `LoginAndSessions.test.ts` run | 39 tests passed |
| Role icon rendering | `pnpm --filter sidra_app exec vitest run src/features/guild/components/RoleIcon.test.tsx` | 3 tests passed |
| React Admin | `pnpm --filter sidra_admin test:ui` | 8 files, 25 tests passed |
| Gateway NATS recovery | `rebar3 eunit --module=gateway_nats_pool_conn,gateway_nats_pool,gateway_nats_rpc,gateway_nats_rpc_handler,health_handler,gateway_nats_resubscribe_tests` | 17 tests passed, including late readiness and fake-TCP restart/resubscription |
| Gateway permissions and normalization | `rebar3 eunit --module=guild_data_normalize_tests,guild_members_roles_owner_test` | 21 tests passed |
| CLI compatibility | `go test ./...` from `tools/sidractl` | Passed |
| Web catalogs | `pnpm --filter sidra_app i18n:compile` | Lingui strict compilation passed for all configured catalogs |
| Desktop dependency | `cargo tree --locked -i libz-sys` from `apps/desktop/native/webauthn` | Locked dependency resolution succeeded |
| Patch whitespace | `git diff --check` | Exit 0; Git printed line-ending conversion warnings for existing mixed-line-ending files |

## Broader checks that did not pass

- The full API Vitest run reported 616 files, 5,363 passed, 35 failed, and 101 skipped. No clean pre-change baseline was available, so the 35 failures are not attributed to this integration or dismissed as baseline failures.
- API and web typechecks reported errors across existing email, gift-code, PostgresKV, and user-content areas. A clean baseline comparison was not available; these typechecks are not green.
- The media-proxy Cargo test did not compile in the WSL mirror. The compiler stopped in unchanged `internal.rs` (`synthetic_image`) and `self_origin.rs` option-type code. This remains unverified; no Rust source was changed to mask the mirror discrepancy.

## Runtime and interaction coverage

- `pnpm dev:status` reported all six health endpoints as HTTP 200: API, Gateway, SIDRA web, Admin React, Admin backend, and Profile.
- SMTP behavior was verified at the TLS-mode unit level; a live SMTP transport/server integration was not run.
- Role icon API, schema, deletion, and rendered icon behavior were tested. Browser interaction for image crop/upload and emoji-picker selection was not run.
- The SSO provider diagnostic command remains blocked because the API has no ACL-protected connectivity-probe endpoint. `sidractl` can authenticate for existing Admin operations, but probing from the CLI host would not verify the API container network. No unauthenticated or direct-database probe was introduced.
