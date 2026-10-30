# SIDRA agent fast iteration guide

Use the existing local development environment. Optimize for HMR and incremental service reloads; do not rebuild or restart the whole stack for ordinary code changes.

## Workspace and startup

- The source of truth is the Windows checkout at `D:\Haze\sidra`.
- While `pnpm dev:frontend`, `pnpm dev:admin`, `pnpm dev:backend`, or `pnpm dev:full` is running, its file watcher syncs changed files from the Windows checkout into the native WSL2 workspace at `/root/projects/sidra`. Make edits in the Windows checkout; do not edit the WSL mirror directly.
- Start by checking `pnpm dev:status`. Reuse healthy services. If the development stack is stopped, run `pnpm dev:frontend` and `pnpm dev:admin` in separate terminals. These commands start missing native infrastructure and backend dependencies and reuse healthy systemd services.
- Keep the command terminals open while editing so file sync, log streaming, and HMR continue. Ctrl+C detaches the log view; managed services stay running. Docker Desktop is not part of the normal workflow.

## Edit and reload policy

- Web React, TypeScript, and CSS changes use Rspack HMR. Admin React changes use Vite HMR. Do not run a production build or restart services for these changes.
- API TypeScript runs with `tsx watch`; let its watcher reload the API process when its files change.
- Before touching Rust, BEAM, or other compiled services, inspect that service's task and logs. Let its existing incremental watcher handle the change when available. If a reload is technically required, rebuild/restart only the affected crate or service. Do not restart the entire backend or infrastructure for a service-local change.
- Do not claim a compiled Rust/BEAM change hot-reloaded unless you verified that it did. Tell the user if a scoped incremental compile/reload was necessary, and do it yourself instead of asking them to restart the whole project.

## Avoid costly or destructive setup

- Do not rerun `pnpm dev:setup`, `pnpm install`, or package installation at the start of a task. Check for an actual missing dependency or changed lockfile first.
- Do not run `cargo clean`, delete `target`, clear the pnpm/Cargo caches, run a full workspace build, or make a production build for normal development changes.
- Keep existing databases and `.sidra/dev` data. Never reset, recreate, or reseed them as a shortcut for a local code change.
- Avoid `pnpm dev:stop`, `pnpm dev:infra:stop`, and `pnpm dev:infra:restart` unless the user asked for it or diagnostics identify a specific recovery need. Check `pnpm dev:status` and relevant service logs first.

## Verification

- Use the narrowest relevant lint, typecheck, or health check for the change. Confirm the affected local endpoint or HMR result.
- If a service must be restarted, restart only its managed unit and confirm its health afterward. Leave unrelated services running.
- Report what updated automatically, any unavoidable scoped compile/reload, and any checks that still fail for unrelated reasons. Do not ask the user to rebuild or restart the whole project when the agent can handle the scoped action.
