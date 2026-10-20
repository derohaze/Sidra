# Sidra Branding and Workspace Organization Plan

## Goal

Make all first-party product names, paths, package identities, endpoints, and deployment metadata consistently use Sidra; consolidate local development state under one Sidra-owned directory; and verify that behavior remains intact.

## Constraints

- Preserve local databases, uploads, encryption/session state, caches, and other existing development data while moving it.
- Keep a reusable, dry-run-first migration utility and exercise it on fixtures before applying repository changes.
- Do not rewrite third-party dependency sources, upstream attribution, copyright notices, or license texts as product branding.
- Treat generated dependency/build trees separately from first-party source; rebuild or relocate them only when their path contracts are understood.
- Make each path and identifier change with its manifests, runtime configuration, scripts, documentation, and tests.
- Keep the external deployment provider's configuration below the deployment root.

## Architecture

Use one local-state root, `.sidra/`, with `cargo-home/`, `pnpm-store/`, and `dev/` children. Keep source categories (`apps/`, `services/`, `packages/`, `crates/`, `tools/`, `assets/`, and documentation) as explicit ownership boundaries. Move the external-provider deployment configuration under `deploy/` and update every consumer path. Use a data-driven text/path migration utility with dry-run, collision detection, backups, and a final audit.

## Phases

### Phase 1: Inventory and safety baseline

- [x] Confirm repository-local instructions and existing changes without relying on unavailable Git metadata.
- [x] Inventory retired brand strings and path components in first-party text files, filenames, manifests, endpoint definitions, workflows, containers, and docs.
- [x] Separate first-party product identifiers from external dependency names and required attribution.
- [x] Record file counts, sizes, and local-state directory destinations.
- [x] Store the exact replacement map and a recoverable backup outside the source tree.

### Phase 2: Migration utility and fixture checks

- [x] Add a generic migration utility that consumes an external mapping file, defaults to dry-run, rejects path collisions, and backs up every changed file.
- [x] Add fixture tests for content changes, case variants, filenames, collisions, dry-run behavior, and rollback material.
- [x] Run the utility against fixtures and inspect the report before touching project files.

### Phase 3: Workspace identity and local-state paths

- [x] Move existing local data into `.sidra/cargo-home/`, `.sidra/pnpm-store/`, and `.sidra/dev/` without deleting or recreating data.
- [x] Update Cargo, pnpm, dev scripts, devcontainer mounts/permissions, ignore rules, and runtime state paths.
- [x] Rebrand product-owned crate/package names, environment variables, config keys, desktop identifiers, domains, and endpoints using a dependency-ordered mapping.
- [x] Reorganize deployment provider files below `deploy/` and repair build contexts and service references.

### Phase 4: Source, assets, and documentation migration

- [x] Rebrand first-party source, UI strings, assets/filenames, scripts, workflows, docs, and sample configurations.
- [x] Clarify mixed ownership under the profile feature: service implementation versus application design and static assets.
- [x] Replace stale architecture guidance with a current Sidra component/ownership map while preserving useful operational facts.
- [x] Keep protected legal and third-party attribution intact and document each excluded match by category without copying sensitive contents.

### Phase 5: Verification and delivery

- [x] Run the migration audit over first-party files and paths; require zero retired-brand matches outside protected attribution/dependency data.
- [ ] Run formatting, lint, type checks, package checks, endpoint/config validation, relevant tests, and production builds. Targeted checks pass; full suites are blocked by unavailable Docker and missing generated/WASM dependencies.
- [ ] Start the local stack, verify health/readiness and representative client flows, and confirm local data survived the path moves. Docker Desktop's Linux Engine is unavailable in this environment.
- [x] Review changed-path inventories, backup contents, runtime identifiers, and deployment contexts.
- [ ] Report completed checks, any protected occurrences, and any remaining external rename work.

## Decision log

| Decision | Rationale |
|---|---|
| Use `.sidra/` as the root of local development state | A single product-owned root groups tool caches and runtime state while retaining recognizable child purposes. |
| Keep the migration utility data-driven and the exact retired-name map outside the repository | This permits safe, repeatable migration mechanics without leaving retired names in first-party source. |
| Preserve required external attribution and license metadata | These are provenance records, not product identifiers, and must be handled separately from UI and runtime branding. |
| Migrate deployment-provider files beneath `deploy/` | Deployment concerns then have one discoverable root and provider-specific subfolders. |

## Known environment limitation

The current workspace directory has no `.git` metadata, so Git status/diff cannot establish a clean baseline or provide rollback. Use a timestamped external backup and file-level manifests before edits; do not claim a Git diff is available.
