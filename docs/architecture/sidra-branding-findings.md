# Sidra Branding and Workspace Findings

## Requirements

- The product's single public brand is Sidra.
- Product-controlled names must be normalized across code, folders, packages, endpoints, deployment, and documentation.
- Local dependency caches and development runtime state should live below one Sidra-named root without data loss.
- Deployment-provider configuration belongs below the deployment root.
- A script should make the migration systematic and leave auditable backup/report artifacts.
- Validate behavior after changes with the relevant checks and runtime flows.

## Research findings

- Root manifests define both Rust and pnpm workspaces. The workspace currently sets a repository-local pnpm store path.
- The local Cargo wrapper and devcontainer set a repository-local Cargo home path.
- The Rust dev tool owns local runtime state paths for gateway configuration, logs, and object storage; these paths are also created at startup.
- The local runtime tree contains a log and object-storage state, including local keys and uploaded/test data. It must be moved intact.
- Deployment files currently live in both a general deployment root and a provider-specific root. Container build contexts and scripts may depend on those locations.
- The profile area contains a service implementation, profile-related static assets, and a design brief that targets the web app. Ownership should be made explicit before moving individual contents.
- The workspace lacks `.git` metadata in this session. Earlier notes in the architecture journal describe Git-backed state, but current filesystem evidence takes precedence for rollback planning.
- Root source directories use conventional lowercase ownership categories. A blanket rename of all directories would add churn without improving boundaries.

## Technical decisions

| Decision | Rationale |
|---|---|
| The local-state root is `.sidra/` with `cargo-home/`, `pnpm-store/`, and `dev/` children. | It satisfies the requested grouping while preserving the distinct purpose of each dataset. |
| Keep external migration mappings and backups outside the source tree. | Repository audits should describe the new identity only; recovery material remains available without becoming shipped source. |
| Keep required third-party names and provenance records outside the product rename. | These references identify external projects and licensing provenance rather than Sidra's own brand. |
| Keep directory names that already express clear ownership; reorganize only demonstrated mixed boundaries. | Folder moves must follow dependency and ownership evidence, not visual symmetry. |

## Sources

- `pnpm-workspace.yaml`
- `tools/dev/run-local-cargo.mjs`
- `tools/dev/src/paths.rs`
- `.devcontainer/docker-compose.yml`
- `services/profile/DESIGN.md`
- `deploy/` and provider-specific deployment definitions
- `docs/architecture/ENTERPRISE_RESTRUCTURING_PROGRESS.md` (historical context; verify against current files)
