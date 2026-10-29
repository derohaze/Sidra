# SIDRA Local Development Overhaul

## Current baseline

The Windows checkout is `D:\Haze\sidra`. Its working tree already contains 266 staged paths; this work preserves those staged changes and leaves the original checkout in place.

The running development stack currently uses the `sidra-dev` Docker Compose project. Its workspace container mounts the Windows checkout at `/workspaces/sidra`, and `apps/web/rspack.config.mjs` polls that tree every second. This confirms the development server is watching a Windows-mounted tree through Docker. During the baseline check, the workspace container used about 6.7 GiB of memory and 83% CPU; the Rspack Node process used about 53% CPU, and `http://localhost:8088/` timed out. The captured container logs did not identify a more specific Rspack exception, so the exact trigger for the unresponsive server remains under investigation.

The current devcontainer runs the API, Rust services, Gateway, media proxy, admin backend, and Rspack. The Vite admin UI was not running at the time of inspection, and `http://localhost:5173/@vite/client` timed out. The root package scripts do not yet define `dev:frontend`, `dev:backend`, `dev:setup`, `dev:status`, or `dev:stop`. On Windows, `tools/dev/run-local-cargo.mjs` starts Docker Desktop before ordinary development commands.

The Debian WSL2 distribution is installed with systemd enabled. It currently has Bun 1.3.5 and Redis, but no Node.js, Rust, Erlang, PostgreSQL, NATS, or Meilisearch binaries. Windows also has a separate Redis process listening on port 6379, so native Valkey will use the existing development mapping on port 16379.

The active Docker stack contains a PostgreSQL 16 database of about 10 MiB. A local SQL dump was saved at `.sidra/dev/migration/postgres-2026-10-28.sql` before changing the runtime. No Docker container or volume has been stopped or removed.

## Port registry

| Service | Local port | Notes |
| --- | ---: | --- |
| SIDRA web entry and proxy | 8088 | Browser entry point |
| API | 8080 | Routed through port 8088 |
| Realtime Gateway | 8771 | Routed through port 8088 |
| Media proxy | 8082 | Routed through port 8088 |
| App proxy | 8773 | Internal development route |
| Rspack | 3000 | Internal; HMR uses the 8088 WebSocket route |
| PostgreSQL | 5432 | Loopback only |
| Valkey | 16379 | Avoids the existing Windows listener on 6379 |
| NATS client / monitoring | 4222 / 8222 | Loopback only |
| Meilisearch | 7700 | Loopback only |
| SeaweedFS S3 | 8333 | Loopback only; data under `.sidra/dev/seaweedfs` |
| LiveKit | 7880–7882 | Full profile only |
| Admin React / Vite | 3020 | Canonical browser URL |
| Admin authentication backend | 3021 | Internal to the WSL host |
| Profile sidecar | 3010 | Avoids the former shared port 3000 |
| Mailpit SMTP / UI | 1025 / 8025 | Development-only |

## Implementation phases

1. **Audit and baseline** — record existing processes, ports, filesystem behavior, and local data. Initial inventory is recorded above; exact Rspack failure evidence remains open.
2. **Linux-native WSL workspace and services** — create `~/projects/sidra` without changing the Windows checkout; preserve ignored local settings, persistent object-store data, and the Git index; install the WSL toolchain and native services.
3. **Startup and process management** — add idempotent setup, frontend, admin, backend, full, status, stop, and infrastructure commands. Use systemd units for shared long-running tasks so concurrent frontend/admin terminals reuse the same healthy processes.
4. **Web HMR and proxy** — keep port 8088 canonical, remove polling from the Linux-native workspace, retain polling only for the optional devcontainer, and verify missing assets and WebSocket upgrades.
5. **Admin React** — serve Vite at port 3020, move the internal Rust auth backend to 3021, and stop watching the React UI from `cargo watch`.
6. **Dependency and disk use** — reuse the existing pnpm/Cargo caches where compatible, exclude Windows build outputs from the Linux workspace, and document persistent versus disposable data.
7. **Integration verification** — verify fresh and repeated startup, page rendering, HMR, admin authentication, API and WebSocket health, persistent data, shutdown, ports, and resource use. A Windows reboot check remains a separate acceptance step.

## Progress and blockers

- Baseline captured; Docker services remain running until the native replacement is prepared.
- PostgreSQL data has a local dump; the Docker volumes remain intact.
- Implementation and WSL cold-start checks are in progress.
- Completion will not be claimed until the `pnpm dev:frontend` / `pnpm dev:admin` workflow has also been checked after a Windows reboot.
