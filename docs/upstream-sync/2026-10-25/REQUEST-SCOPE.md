# SIDRA — COMPLETE ENTERPRISE UPSTREAM INTEGRATION

## Latest execution scope override (2026-10-25)

The user has resumed the **full 977-commit range** after the Admin checkpoint. Continue all applicable work across the requested workstreams, adapting to the current SIDRA codebase. In each turn, complete the largest cohesive batch that can be reviewed and verified, record the ledger and progress checkpoint, then pause for the user's next continuation. Preserve SIDRA branding, architecture, security, tests, and existing uncommitted changes. Do not commit, push, merge, release, or deploy.

The earlier Admin-only override below is retained as historical context; this latest direction supersedes it. The original assignment remains recorded below.

## ROLE AND MISSION

Act as the Principal Software Architect, Senior Full-Stack Engineer, Infrastructure Engineer, Security Engineer, and QA Lead for **SIDRA**.

This is a complete upstream integration and modernization assignment.

You must implement every applicable missing change from Fluxer into the existing SIDRA codebase, including:

- New features.
- Bug fixes.
- Security fixes.
- Refactoring.
- Performance improvements.
- Architecture improvements.
- Infrastructure and deployment improvements.
- CI/CD improvements.
- Developer tooling.
- Documentation and localization.
- Relevant tests and regression coverage.

**This is not a request to replace SIDRA with Fluxer.**

SIDRA is an independently branded and reorganized application. Its architecture, identity, customized behavior, and existing working functionality must be preserved.

Complete the actual implementation and verification, not merely a plan or audit.

Work within the existing local SIDRA repository.

Do not create additional repositories, worktrees, or unnecessary branches.

Do not commit, push, release, or deploy anything. The user controls those operations.

---

# 1. AUTHORITATIVE REPOSITORIES AND REVISIONS

## SIDRA — Destination

Repository:

https://github.com/derohaze/Sidra

Verified GitHub reference:

`64e2d5d872861aff4edcf4244e41ef6255d62dd2`

This is the last inspected remote snapshot, dated October 21, 2026.

**IMPORTANT:** The local repository may contain newer, uncommitted, or unpublished development. Inspect it before doing anything.

The local working tree is the authoritative destination.

Never assume GitHub's snapshot contains every recent SIDRA customization.

## Fluxer — Source

Repository:

https://github.com/fluxerapp/fluxer

Previous known upstream revision:

`8d09cf566c361e996e819430d0c960c1ffd93048`

Current pinned target:

`4d59c87a2ab054769d4caf59ac004bf02985d76d`

Dated October 25, 2026.

Comparison:

https://github.com/fluxerapp/fluxer/compare/8d09cf566c361e996e819430d0c960c1ffd93048...4d59c87a2ab054769d4caf59ac004bf02985d76d

This upstream range contains 977 commits:

| Category | Count |
|---|---:|
| Features | 391 |
| Bug fixes | 141 |
| Refactoring | 158 |
| Performance | 55 |
| Tests, builds, maintenance, documentation, styling, and CI | 232 |
| TOTAL | 977 |

The count is for upstream history, not necessarily the number of changes missing from SIDRA.

Some features may already exist locally. Others may have been rewritten or customized.

**Determine the exact missing functionality before implementing anything.**

Also verify whether the two preceding upstream commits, PR #3532 and PR #3533, are already integrated. The inspected SIDRA repository already contains implementations and tests associated with both.

Avoid duplicate integration.

Pin the upstream revision for the entire task. Do not continually chase newer commits.

---

# 2. SIDRA'S VERIFIED REPOSITORY STRUCTURE

Do not assume Fluxer's original directory names are still valid.

SIDRA has a custom monorepo structure.

Use the following mapping as the initial source-to-destination guide:

| Fluxer upstream | SIDRA destination |
|---|---|
| `fluxer_app/` | `apps/web/` |
| `fluxer_admin/` | `apps/admin/` |
| `fluxer_desktop/` | `apps/desktop/` |
| `fluxer_docs/` | `apps/docs/` |
| `fluxer_api/` | `services/api/` |
| `fluxer_api/pkgs/` | `services/api/pkgs/` |
| `fluxer_gateway/` | `services/realtime-gateway/` |
| `fluxer_media_proxy/` | `services/media-proxy/` |
| `fluxer_app_proxy/` | `services/app-proxy/` |
| `fluxer_messages/` | `services/messages/` |
| `fluxer_push/` | `services/push/` |
| `fluxer_gifs/` | `services/gifs/` |
| `fluxer_static/` | Inspect `services/static/` and `assets/static/` |
| `fluxer_users/` | `services/users/` |
| `fluxer_unfurl/` | `services/unfurl/` |
| Shared upstream packages | `packages/` |
| Shared upstream Rust components | `crates/` and the relevant service |
| `deploy/helm/fluxer/` | `deploy/helm/sidra/` |
| `fluxer_rexctl/` | New isolated `tools/sidractl/` |

This mapping is not exhaustive.

Use dependency analysis, package names, imports, Git history, and actual local code to resolve the remaining mappings.

Never recreate obsolete root directories such as `fluxer_app/`, `fluxer_api/`, or `fluxer_gateway/` simply because an upstream patch references them.

Never introduce duplicate package implementations.

Use SIDRA's current package names, imports, workspace aliases, and naming conventions.

Existing workspace references such as `@sidra/*` are authoritative.

---

# 3. IMMUTABLE SIDRA IDENTITY AND DESIGN

## Absolute branding protection

The application is named:

**SIDRA — سيدرا**

Not Fluxer, WARIF, or Delight.

Preserve the existing product-owned:

- Application name.
- Logos, symbols, icons, and wordmarks.
- Domains and URLs.
- Theme defaults.
- Color palette.
- Fonts and typography.
- Layouts and component styling.
- Login design.
- Chat interface.
- Profile cards and decorations.
- Server and channel layout.
- Navigation.
- Modals, menus, and popouts.
- Animations.
- Badges and avatar artwork.
- Desktop and application identifiers.
- Email branding.
- Configured deployment identifiers.

### Authoritative branding files

Inspect and protect:

`config/branding.json`

`assets/branding/`

`assets/static/marketing/branding/`

`assets/static/avatars/`

`assets/static/app-badges/`

`tools/branding/`

`apps/web/src/features/app/config/ProductConstants.ts`

`apps/web/src/features/theme/`

`apps/web/src/features/theme_studio/`

`apps/web/src/features/app/components/layout/`

`apps/web/src/features/auth/`

`services/profile/`

Branding reference:

https://github.com/derohaze/Sidra/blob/64e2d5d872861aff4edcf4244e41ef6255d62dd2/config/branding.json

The inspected branding configuration uses:

- Product name: Sidra.
- Configured domain: `onsidra.com`.
- Primary accent: `#7F49B4`.

These values must not be replaced with Fluxer's defaults.

Do not assume that a configured external domain is necessarily a verified deployed service.

The actual local branding configuration takes precedence.

### Important design principle

**New functionality is allowed. New upstream visual identity is not.**

If Fluxer adds a new settings page, implement that capability using SIDRA's existing design language.

If the new feature requires a new modal, create a SIDRA-styled modal.

Do not replace SIDRA's existing colors, components, or visual hierarchy with upstream alternatives.

Preserve the existing visual appearance for users who have not customized their themes.

---

# 4. THEME SYSTEM — SPECIAL REQUIREMENT

SIDRA already has a theme system and a Theme Studio.

Existing verified paths:

`apps/web/src/features/theme/`

`apps/web/src/features/theme_studio/ThemeStudio.tsx`

`apps/web/src/features/theme_studio/ThemeStudioStandaloneApp.tsx`

`apps/web/src/features/theme_studio/sections/`

`apps/web/src/features/theme_studio/state/`

`apps/web/src/features/theme_studio/commands/`

`apps/web/src/features/theme_studio/utils/`

`apps/web/scripts/GenerateColorSystem.ts`

`apps/web/scripts/GenerateThemeVariables.ts`

### Source functionality

Fluxer added or expanded:

- Theme profiles.
- Per-account theme storage.
- Custom color tokens.
- Custom font settings.
- Theme backups and imports.
- Theme assets.
- Theme sharing.
- Quick CSS editing.
- Dedicated theme settings.
- Theme synchronization.
- Desktop theme editor integration.

Relevant upstream references:

https://github.com/fluxerapp/fluxer/blob/4d59c87a2ab054769d4caf59ac004bf02985d76d/fluxer_app/src/features/theme_settings/ThemesTab.tsx

https://github.com/fluxerapp/fluxer/blob/4d59c87a2ab054769d4caf59ac004bf02985d76d/fluxer_app/src/features/theme_settings/components/ColorsAndFontsSection.tsx

https://github.com/fluxerapp/fluxer/commit/099ec70700f90fdbed1e319c6cee3cabd70f5c7b

### Implementation rules

Integrate every missing upstream customization capability into SIDRA's existing Theme Studio and settings infrastructure.

Do not build a second competing theme manager.

Preserve existing user theme data and migration paths.

Maintain the exact original default theme.

Implement optional user-controlled overrides.

Ensure that resetting a user's customization restores SIDRA's original theme, not Fluxer's defaults.

Theme import/export must validate data and avoid unsafe file operations.

Custom CSS must have appropriate validation and isolation. Do not allow theme customization to introduce privileged JavaScript execution or bypass security policy.

Verify that personal themes do not change the global product branding for other users.

### Theme acceptance tests

Capture before-and-after screenshots using identical application state and viewport settings.

When no custom theme is selected, there must be no unintended visual difference.

Test:

- Default theme.
- Light and dark variants where supported.
- Custom colors.
- Custom fonts.
- Theme import and export.
- Invalid theme data.
- Reset to default.
- Per-account persistence.
- Desktop synchronization.
- Arabic RTL.
- Responsive layouts.
- Quick CSS.
- Theme conflicts during account switching.

**Any global default design regression is a release blocker.**

---

# 5. REPOSITORY AND GIT SAFETY

Previous broad integrations caused thousands of unexpected changes.

Do not repeat that workflow.

Before modifying files, inspect:

```bash
git status
git status --short
git branch --show-current
git remote -v
git log -10 --oneline --decorate
git stash list
git worktree list
git diff --stat
git diff --cached --stat
```

Record the starting state.

Inspect the existing upstream synchronization records:

`docs/upstream-sync/`

These records include historical references to Delight and the earlier 561-commit integration.

Treat them as historical evidence, not as proof of the current local state.

Inspect the local code and Git history to determine what is actually integrated.

Do not reapply work that is already present.

### Forbidden

- No additional worktrees.
- No additional repositories.
- No new branches without explicit authorization.
- No `git reset --hard`.
- No destructive `git clean`.
- No force checkout.
- No blind `git merge upstream/main`.
- No blind mass cherry-pick.
- No automated mass renaming.
- No re-running SIDRA's full branding migration.
- No automatic commits.
- No pushes.
- No deployments.
- No replacing the existing working tree with an upstream copy.
- No deleting project-owned files merely because upstream removed them.

Preserve all unrelated uncommitted modifications.

If an in-progress merge or unsafe Git state exists, report the blocker before any integration changes.

### Controlled implementation

Perform the work in the existing checkout.

Process one bounded subsystem or cohesive dependency group at a time.

After each group:

1. Review the changed-file list.
2. Run focused tests.
3. Fix regressions.
4. Record evidence.
5. Update the progress checkpoint.
6. Proceed to the next group only when safe.

Do not accumulate thousands of unreviewed file changes.

Large cumulative diffs are acceptable only when every change is traceable to actual required functionality.

Avoid modifying lockfiles or generated artifacts until their corresponding source/dependency changes require it.

---

# 6. COMPLETE UPSTREAM DISCOVERY

Fetch the pinned upstream revision safely.

Do not automatically merge it.

Recommended source analysis:

```bash
git fetch upstream

git log --reverse --oneline \
  8d09cf566c361e996e819430d0c960c1ffd93048..4d59c87a2ab054769d4caf59ac004bf02985d76d

git diff --name-status --find-renames \
  8d09cf566c361e996e819430d0c960c1ffd93048 \
  4d59c87a2ab054769d4caf59ac004bf02985d76d
```

If the upstream remote is absent, inspect the existing remote names before configuring one.

Review the complete history rather than relying on GitHub Compare's 300-file display limit.

For every upstream commit:

- Identify the affected behavior.
- Identify changed upstream paths.
- Map those paths into SIDRA's current architecture.
- Determine whether an equivalent feature already exists.
- Identify conflicts with custom functionality.
- Identify required schema or configuration changes.
- Determine the correct integration technique.
- Find associated tests.
- Record implementation and verification results.

Use `git show`, `git diff`, `git blame`, and source inspection to obtain the exact patch hunks and accurate source line references.

Do not invent line numbers.

Commit descriptions alone are insufficient evidence.

### Existing-change classification

Every upstream commit must be classified as:

- Already integrated.
- Functionally equivalent in SIDRA.
- Newly implemented.
- Adapted to SIDRA.
- Superseded by later upstream changes.
- Incompatible and blocked, with evidence.

An upstream change must not be silently discarded.

The goal is complete functionality and correction coverage at the target revision, not mechanical duplication of obsolete intermediate implementations.

---

# 7. IMPLEMENTATION WORKSTREAMS

Complete every applicable missing feature, correction, refactor, and performance optimization from the pinned upstream history.

The following workstreams identify the major known changes.

They are not a substitute for processing the full commit inventory.

## WORKSTREAM A — Authentication and account security

Implement the latest relevant upstream improvements to:

- Identifier-first sign-in.
- Email-code authentication.
- Account recovery.
- Passkey handling.
- Recovery link consumption.
- MFA backup codes.
- Account setup and claim flows.
- SSO identity linking.
- Registration policies.
- Email domain restrictions.
- Session handoff.
- Desktop login.
- Device and account switching.
- Security controls and rate limits.

Relevant SIDRA directories:

`services/api/src/api/auth/`

`services/api/src/api/user/`

`apps/web/src/features/auth/`

`apps/desktop/src/`

`packages/schema/`

Upstream example:

https://github.com/fluxerapp/fluxer/blob/4d59c87a2ab054769d4caf59ac004bf02985d76d/fluxer_api/src/api/auth/AuthMfa.ts

Do not replace SIDRA's authentication origins or WebAuthn configuration.

Test the complete authentication lifecycle.

## WORKSTREAM B — Gateway and concurrent connections

Implement the final upstream Gateway improvements:

- WebSocket hibernation.
- Reduced idle-session memory.
- Connection-start queue.
- Session admission limits.
- Per-socket session-start serialization.
- Reconnection behavior.
- Rolling restart handling.
- Presence optimization.
- Connection compression improvements.
- Memory and scheduler sizing.
- Failure recovery.
- Guild/session process lifecycle improvements.

Relevant SIDRA path:

`services/realtime-gateway/`

Upstream examples:

https://github.com/fluxerapp/fluxer/blob/4d59c87a2ab054769d4caf59ac004bf02985d76d/fluxer_gateway/src/gateway/gateway_handler.erl

https://github.com/fluxerapp/fluxer/blob/4d59c87a2ab054769d4caf59ac004bf02985d76d/fluxer_gateway/src/gateway/gateway_concurrency.erl

https://github.com/fluxerapp/fluxer/commit/17c34b978bb440614a57196aea89386cc007bcb5

Preserve SIDRA's existing call handling, membership authorization, event contracts, and Gateway security.

Test repeated connection storms, reconnections, message ordering, shutdowns, and concurrent clients.

## WORKSTREAM C — Message, forum, and community functionality

Integrate all missing changes affecting:

- Messages.
- Threads.
- Forums.
- Channel navigation.
- Search.
- Pinned messages.
- Forwarding.
- Hover previews.
- Context menus.
- Member permissions.
- Community visitors.
- Blocked messages.
- Read/unread state.
- Announcements.
- Notifications.
- Gateway events.

Relevant directories:

`apps/web/src/features/channel/`

`apps/web/src/features/messaging/`

`apps/web/src/features/forum/`

`apps/web/src/features/threads/`

`services/api/src/api/channel/`

`services/api/src/api/search/`

`services/realtime-gateway/src/`

Do not change SIDRA's message layout or channel styling.

Integrate improvements inside existing UI components.

## WORKSTREAM D — Media, attachments, and privacy

Integrate:

- Metadata stripping.
- Audio duration detection.
- File validation.
- Media transformation improvements.
- Attachment processing.
- Memory safeguards.
- Storage improvements.
- Image and video handling.
- Relevant proxy changes.

SIDRA paths:

`services/media-proxy/`

`services/api/src/api/attachment/`

`services/app-proxy/`

Upstream reference:

https://github.com/fluxerapp/fluxer/blob/4d59c87a2ab054769d4caf59ac004bf02985d76d/fluxer_media_proxy/src/media_process/strip/mod.rs

Test real image, audio, video, and attachment fixtures.

Preserve existing storage integrations, including S3-compatible services.

## WORKSTREAM E — Voice, video, and streaming

Apply all missing upstream voice and video changes.

Preserve SIDRA's existing LiveKit integration and server-side premium security rules.

Important existing SIDRA security limitation:

`docs/security-refactor/MASTER-PLAN.md`

Phase 2 records unresolved trusted media-level enforcement for Free users.

Do not replace existing safeguards or falsely mark this limitation resolved.

If upstream changes provide a real compatible solution, integrate and validate it.

Otherwise preserve the unresolved finding and provide clear evidence.

Test:

- Voice join and leave.
- Video publication.
- Camera handling.
- Screen sharing.
- Audio devices.
- Push-to-Talk.
- Reconnection.
- Permission revocation.
- Free and Premium entitlements.
- 720p/30fps restrictions using a trusted media validation path.

## WORKSTREAM F — Account Engine and Desktop

Integrate the new account-management engine and all related Desktop improvements.

Relevant SIDRA paths:

`apps/desktop/`

`apps/web/src/features/gateway/`

`apps/web/src/features/app/`

Upstream example:

https://github.com/fluxerapp/fluxer/blob/4d59c87a2ab054769d4caf59ac004bf02985d76d/fluxer_app/src/features/account_engine/core/AccountEngineCore.ts

Review:

- Background account engine.
- Account switching.
- SQLite cache.
- Session state.
- Gateway snapshots.
- IPC.
- Electron security.
- Offline recovery.
- Native passkey behavior.
- Window and theme integration.

Preserve SIDRA desktop branding, package identifiers, download endpoints, and updater origin.

## WORKSTREAM G — Billing, Premium, and Operator Pass

Integrate all applicable upstream changes covering:

- Subscription lifecycle.
- Refund processing.
- Payment dispute reviews.
- Gift codes.
- Lifetime entitlements.
- Premium reconciliation.
- Billing grace periods.
- App Store and Google Play.
- Payment webhook integrity.
- Business invoice support.
- Operator Pass functionality.

Upstream payment review reference:

https://github.com/fluxerapp/fluxer/blob/4d59c87a2ab054769d4caf59ac004bf02985d76d/fluxer_api/src/api/payment_disputes/PaymentDisputeReviews.ts

Operator Pass should be treated as an actual feature workstream, not automatically skipped.

Implement its relevant technical capabilities using SIDRA product branding and configurable product rules.

Do not copy Fluxer's specific commercial prices, merchant identities, externally controlled accounts, or unsupported financial promises.

Where product-specific business configuration is missing, implement the functional system behind safe configuration or feature flags and document the values required for activation.

Do not weaken SIDRA's existing Premium authorization.

Preserve all security regression tests.

## WORKSTREAM H — Administration

Integrate all applicable new Admin capabilities:

- Account settings.
- Registration management.
- SSO configuration.
- Branding management.
- Gift codes.
- Payment disputes.
- Operator Pass management.
- Moderator tools.
- Account deletion.
- Audit logs.
- Community management.
- New API contracts.

SIDRA paths:

`apps/admin/`

`services/api/src/api/admin/`

`packages/schema/`

The inspected GitHub version of SIDRA has a Rust-based Admin frontend.

The local version may have a newer React implementation in progress.

**Inspect the actual local implementation before changing anything.**

If React Admin already exists, preserve it and integrate new capabilities through its component and API architecture.

If Rust Admin remains active, preserve its functionality and appearance while integrating necessary changes.

Do not introduce a separate Admin redesign as part of this task.

Do not remove an existing Admin implementation before full parity and testing.

Maintain the permanent Admin ACL coverage test:

`services/api/src/api/admin/tests/AdminRouteAclCoverage.test.ts`

New administrative routes must be included in authorization and audit coverage.

## WORKSTREAM I — PostgreSQL and database performance

Implement applicable upstream improvements to:

- KV querying.
- Keyset pagination.
- Message ordering.
- Database compression.
- Query optimization.
- Worker database writes.
- Schema maintenance.
- Search integration.
- Transaction safety.

Relevant SIDRA paths:

`services/api/pkgs/postgres/`

`services/api/src/api/database/`

`services/api/src/api/search/`

Upstream example:

https://github.com/fluxerapp/fluxer/blob/4d59c87a2ab054769d4caf59ac004bf02985d76d/fluxer_api/pkgs/postgres/src/Client.ts

### Development database policy

SIDRA is still under development and has no production users.

Development database recreation is allowed when genuinely useful.

However:

- Never delete an existing database merely for convenience.
- Inspect the local database first.
- Preserve or back up any potentially valuable local data.
- Distinguish development services from remote or production services.
- Never reset an unknown database endpoint.
- Prefer tested migrations where practical.
- Keep fresh-install schema generation working.
- Verify migrations and clean initialization.

If an isolated development database contains disposable test data, it may be recreated only after confirming its identity and preservation requirements.

## WORKSTREAM J — Email and notifications

Integrate:

- HTML and MJML templates.
- Notification rendering.
- RTL email support.
- Password reset notices.
- Email-code login templates.
- Bulk SMTP improvements.
- Email delivery behavior.
- Relevant privacy and security changes.

Relevant SIDRA paths:

`services/api/pkgs/email/`

`services/api/src/api/email/`

`services/push/`

Preserve SIDRA sender identity, localization, templates, and configured provider settings.

## WORKSTREAM K — New independent installation and infrastructure CLI

Fluxer introduced `rexctl`, a substantial Go-based self-hosting administration tool.

**We want this functionality in SIDRA.**

However, it must not replace SIDRA's existing Docker architecture.

Upstream example:

https://github.com/fluxerapp/fluxer/blob/4d59c87a2ab054769d4caf59ac004bf02985d76d/fluxer_rexctl/cmd/install.go#L77-L222

Other upstream references:

https://github.com/fluxerapp/fluxer/commit/c8b59edd8a043bba4fd1bb0a8c329de05ad07b7b

https://github.com/fluxerapp/fluxer/commit/3d084c76

### Required SIDRA integration

Create an isolated tool folder:

`tools/sidractl/`

Use Go for this tool unless the existing local architecture provides a clearly compatible implementation.

Adapt the CLI product identity to SIDRA.

Avoid hardcoded Fluxer domains, release names, image references, or credentials.

Include supported capabilities such as:

- Install.
- Status.
- Doctor.
- Logs.
- Start / stop / restart.
- Upgrade.
- Rollback.
- Backup.
- Restore.
- Configuration validation.
- Docker / Podman support.
- Storage configuration.
- Instance diagnostics.
- Safe resource sizing.

Use actual upstream logic where compatible, rather than rewriting everything unnecessarily.

### Absolutely preserve existing deployment paths

`deploy/self-hosting/docker-compose.yml`

`deploy/self-hosting/docker-compose.sidra.yml`

`deploy/self-hosting/docker-compose.proxy.yml`

`deploy/self-hosting/external-object-store.compose.yml`

`deploy/self-hosting/tunnel.compose.yml`

`deploy/self-hosting/Caddyfile`

`deploy/helm/sidra/`

**Do not remove these files or replace them with the new CLI.**

The new CLI should become an optional management interface over supported SIDRA deployment configurations.

Existing manual Docker Compose deployments must continue to work without the CLI.

If upstream rexctl expects a different deployment layout, write an adapter for SIDRA instead of forcing SIDRA to adopt Fluxer's original layout.

Ensure both management paths use compatible settings and service definitions.

Test:

- Manual Compose installation.
- CLI-managed installation.
- Backup and restore.
- Upgrade and rollback.
- Safe config reload.
- External object storage.
- Startup after reboot.
- Docker and supported Podman configurations.
- Failure handling and recovery.

The new tool must not accidentally execute Fluxer's official release images or overwrite SIDRA containers.

---

# 8. INFRASTRUCTURE AND CI/CD INTEGRATION

SIDRA already has GitHub Actions workflows.

Relevant files include:

`.github/workflows/tests.yaml`

`.github/workflows/validate.yaml`

`.github/workflows/helm.yaml`

`.github/workflows/release-image-set.yaml`

`.github/workflows/build-api.yaml`

`.github/workflows/build-gateway.yaml`

`.github/workflows/build-admin.yaml`

`.github/workflows/build-app-proxy.yaml`

`.github/workflows/build-media-proxy.yaml`

The repository currently uses a pnpm workspace, Cargo workspace, Erlang/rebar3, and custom Rust-based development and CI tooling.

Do not replace these systems without an explicit technical requirement.

### CI requirements

Integrate all newly introduced subsystems into the existing CI architecture.

Add targeted validation for:

- `tools/sidractl/` Go builds and tests.
- Existing Docker Compose configurations.
- CLI-to-Compose compatibility.
- Gateway Erlang tests.
- API and database changes.
- Rust service builds and tests.
- Theme behavior.
- Desktop Account Engine.
- Admin authorization.
- Media processing.
- Billing and subscription behavior.
- Security regression tests.
- Generated schema/OpenAPI compatibility.

Avoid duplicating workflows when an existing reusable workflow can be extended.

Use path-aware jobs where appropriate so changes to unrelated services do not trigger unnecessarily expensive builds.

Respect the dependency graph: shared package changes must trigger all affected consumers.

Keep all current deployment artifacts and release names under SIDRA branding.

Do not automatically publish releases, Docker images, or tags.

Do not weaken existing repository security controls or GitHub Actions permission scopes.

---

# 9. DEPENDENCIES, ARCHITECTURE, AND REFACTORING

Implement applicable upstream architectural changes, including:

- Embedded worker support.
- Combined Rust-service mode.
- API startup optimization.
- Lazy-loaded dependencies.
- Gateway memory improvements.
- Reduced duplicate code.
- Improved package boundaries.
- Database performance improvements.
- Memory limits and resource sizing.
- Cleaner service lifecycle.
- Updated build pipelines.
- Security hardening.

Upstream embedded worker example:

https://github.com/fluxerapp/fluxer/blob/4d59c87a2ab054769d4caf59ac004bf02985d76d/fluxer_api/src/api/worker/EmbeddedWorker.ts#L17-L59

These should be compatible operating modes wherever possible.

Do not delete independent services simply because upstream combined them.

Do not remove separate worker deployment support until an alternative has full functionality and the existing mode remains supported or has an explicitly approved migration.

The objective is better efficiency and flexibility, not indiscriminate architectural replacement.

Preserve application boundaries and avoid unnecessary duplication.

---

# 10. SECURITY REGRESSION PROTECTION

SIDRA already contains extensive security-specific modifications.

These must survive upstream integration.

Read before implementation:

`docs/security-refactor/MASTER-PLAN.md`

`docs/security-refactor/AGENT-HANDOFF.md`

`docs/security-refactor/SECURITY-FINDINGS.md`

`docs/security-refactor/TEST-MATRIX.md`

Pay particular attention to:

- SIDRA-specific Admin ACL enforcement.
- Privilege escalation protections.
- Admin API key owner validation.
- Attachment authorization.
- Premium entitlement checks.
- Stripe/App Store/Google Play webhook verification.
- Replay and idempotency protection.
- Gateway authorization.
- File upload security.
- CSRF.
- SSRF.
- Electron IPC and navigation boundaries.
- Container hardening.
- Deployment secrets handling.

Do not replace a hardened SIDRA implementation with a less restrictive upstream implementation.

Where upstream changes touch a previously hardened function, combine the upstream feature with the stronger security behavior.

Add regression tests for every security-sensitive conflict.

Preserve existing unresolved findings; do not claim they are solved merely because upstream added related code.

---

# 11. TESTING AND QUALITY GATES

Testing is mandatory after every implementation batch.

Use the actual repository's supported scripts.

Initial references include:

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm openapi:validate
pnpm --filter sidra_app test
pnpm --filter sidra_api test
cargo fmt --all -- --check
cargo test --workspace --all-features --locked
```

Run Erlang/rebar3 checks and Go module tests from their corresponding directories.

Do not assume that all commands above will work without environment preparation. Inspect their requirements.

Use the existing code generation steps before relevant TypeScript checks.

### Required test coverage

**Feature tests**

Verify functional behavior, validation, persistence, permission handling, and errors.

**Regression tests**

Every applicable upstream bug fix must map to a test or equivalent reproducible verification.

**Security tests**

Preserve SIDRA security guarantees, including negative tests for unauthorized behavior.

**Integration tests**

Verify API, Gateway, database, Redis/Valkey, NATS, search, LiveKit, and storage interactions where relevant.

**E2E tests**

Test representative user journeys:

- Registration and login.
- Account switching.
- Messages and Threads.
- Communities and permissions.
- Voice/video/screen sharing.
- Attachments.
- Theme customization.
- Billing.
- Admin moderation.
- Desktop interactions.

**Visual tests**

Compare the unchanged SIDRA UI before and after integration.

**Performance tests**

Use repeatable benchmarks for latency, memory, throughput, and concurrency.

No performance claim without measurements.

**Deployment tests**

Build the Docker stack, validate Compose overlays, verify Helm, and test the optional CLI separately.

### Strict rules

Never remove tests simply to make CI green.

Never weaken assertions.

Never hide TypeScript errors through broad suppressions.

Never substitute mocks for important integration behavior and then claim full integration coverage.

Record skipped tests and missing infrastructure honestly.

Do not report tests as passed unless executed successfully.

---

# 12. RESOURCE AND DISK USAGE SAFETY

This is a very large monorepo with Rust, Erlang, Node.js, native libraries, and generated assets.

Prevent unnecessary disk growth.

Before heavy builds:

- Inspect free disk space.
- Inspect generated output and existing caches.
- Reuse valid dependency installations.
- Avoid duplicate dependency stores.
- Avoid repeated full rebuilds when targeted testing is enough.
- Keep temporary outputs inside established project directories.
- Avoid repeatedly generating large copies of source trees.
- Bound test and build parallelism according to machine resources.

Do not delete project source, ignored user data, local object storage, databases, `.env` files, or unknown directories in the name of cleanup.

Only remove confirmed disposable build artifacts and caches with a documented recovery path.

Use SIDRA's existing `.sidra/` local-state conventions where applicable.

---

# 13. CHECKPOINTS AND HANDOFF DOCUMENTATION

The task is large enough to span multiple execution contexts.

Maintain a compact, durable progress record.

Create or update:

`docs/upstream-sync/2026-10-25/PLAN.md`

`docs/upstream-sync/2026-10-25/PROGRESS.md`

`docs/upstream-sync/2026-10-25/COMMIT-MATRIX.csv`

`docs/upstream-sync/2026-10-25/FINAL-REPORT.md`

Do not overwrite historical upstream-sync documents.

Do not create hundreds of unnecessary Markdown files.

### PLAN.md

Document:

- Starting repository state.
- Local branch and SHA.
- Upstream target SHA.
- Source-to-SIDRA path mapping.
- Protected customizations.
- Dependency-aware workstream order.
- Known baseline failures.

### PROGRESS.md

Update after each completed subsystem.

Record:

- Workstream.
- Implemented functionality.
- Files changed.
- Tests executed.
- Results.
- Blockers.
- Next workstream.
- Recovery instructions.

The next agent must be able to resume from the latest verified checkpoint without redoing completed work.

### COMMIT-MATRIX.csv

Account for all 977 upstream commits and any preceding missing changes.

Minimum columns:

`upstream_sha,category,upstream_paths,sidra_paths,status,implementation,test_reference,test_result,notes`

Group commits by final feature when useful, but retain SHA-level traceability.

### FINAL-REPORT.md

Include:

- Integrated features.
- Bug fixes.
- Performance improvements.
- Refactoring.
- Infrastructure improvements.
- CLI implementation.
- Database changes.
- CI changes.
- Security verification.
- Theme preservation.
- Test results.
- Outstanding limitations.
- Exact rollback instructions.

---

# 14. PHASED EXECUTION PLAN

Execute the full assignment in bounded phases.

### Phase 0 — Baseline and source audit

Inspect local SIDRA, inventory customizations, map all upstream commits, and determine existing implementation coverage.

### Phase 1 — Shared contracts, dependencies, and security

Integrate foundational changes while preserving SIDRA's existing hardening.

### Phase 2 — Authentication, account state, and database

Integrate authentication improvements and required database changes.

### Phase 3 — Gateway, messages, and real-time behavior

Integrate session, concurrency, event, message, and community improvements.

### Phase 4 — Media, voice, and notifications

Integrate processing, media, streaming, and notifications changes.

### Phase 5 — Frontend functionality and Theme Studio

Implement every applicable frontend feature while preserving SIDRA's established visual design.

### Phase 6 — Desktop Account Engine

Implement the updated engine and associated Desktop functionality.

### Phase 7 — Premium, billing, Admin, and Operator Pass

Integrate new business and administrative systems using SIDRA-specific policies and interfaces.

### Phase 8 — Optional CLI and infrastructure architecture

Implement `tools/sidractl/`, retain existing Docker and Helm deployment methods, and integrate the new tool into CI.

### Phase 9 — Remaining fixes, performance, and refactoring

Resolve outstanding applicable upstream commits, eliminate new code duplication, and validate optimizations.

### Phase 10 — Full-system verification

Run comprehensive tests, security checks, integration scenarios, builds, visual regression checks, and performance benchmarks.

### Phase 11 — Final audit and handoff

Verify every upstream commit is accounted for, review the entire changed-file list, document any incomplete items, and prepare the final report.

Do not mark a phase complete with failing or unexecuted required verification.

If a test is blocked by unavailable infrastructure, record it as blocked and continue with independently safe work. Do not misreport completion.

---

# 15. FINAL DEFINITION OF DONE

The assignment is complete only when:

1. Every upstream commit in scope is accounted for.
2. Every applicable missing feature is implemented.
3. Every applicable bug fix is verified.
4. Relevant performance improvements are integrated and measured.
5. Applicable architectural and refactoring changes are completed.
6. SIDRA's original branding is unchanged.
7. SIDRA's default theme and design remain unchanged.
8. New theme customization features work.
9. The existing Theme Studio is enhanced, not duplicated.
10. New Admin functionality is available without redesigning SIDRA.
11. The updated Account Engine works.
12. The optional `sidractl` tool works independently.
13. Existing Docker Compose configurations still work.
14. Existing Helm configurations still work.
15. CI validates all affected systems.
16. Existing SIDRA security protections are preserved.
17. No custom SIDRA features are lost.
18. Relevant tests and builds pass.
19. No unexplained unrelated file modifications remain.
20. No commit, push, release, or production deployment has occurred.
21. The complete final report accurately identifies anything unresolved.

The absence of production users allows greater flexibility for development schema changes, but does not authorize destructive operations against unknown data.

## EXECUTION DIRECTIVE

Start by inspecting the actual local SIDRA checkout.

Do not reuse old assumptions from previous Fluxer integrations.

Do not create new worktrees.

Do not perform an automatic full-repository upstream merge.

Do not change the original SIDRA design or color palette.

Do not remove existing Docker or Helm support.

Do not leave the optional installation CLI unimplemented merely because upstream treats it as a separate architectural change.

Implement the complete pinned upstream functionality through SIDRA's current architecture.

Use source patches and existing upstream tests wherever practical.

Adapt all new user-facing functionality to SIDRA's design system.

Verify every implementation batch before continuing.

Keep progress documented so work can continue safely after context resets.

At completion, report what is genuinely finished, what remains blocked, and the exact evidence.

**SIDRA MUST REMAIN SIDRA — WITH ALL APPLICABLE NEW FLUXER CAPABILITIES, BUT WITHOUT LOSING ITS OWN IDENTITY, ARCHITECTURE, SECURITY, OR CUSTOM FUNCTIONALITY.**

BEGIN THE IMPLEMENTATION.
