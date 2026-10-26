# sidractl

`sidractl` is the optional, independent management CLI for a self-hosted SIDRA
deployment. It is adapted from Fluxer's `rexctl`, but it manages **SIDRA's own
Compose project** and keeps SIDRA's product identity, image names and domains.

The CLI is a convenience layer only. It does **not** replace or rewrite the
supported deployment files:

- `deploy/self-hosting/docker-compose.yml`
- `deploy/self-hosting/docker-compose.sidra.yml`
- `deploy/self-hosting/docker-compose.proxy.yml`
- `deploy/self-hosting/external-object-store.compose.yml`
- `deploy/self-hosting/tunnel.compose.yml`
- `deploy/self-hosting/Caddyfile`
- `deploy/helm/sidra/`

Manual `docker compose` deployments keep working without `sidractl`, and the
CLI never pulls Fluxer release images.

## Build

```bash
cd tools/sidractl
go build -o sidractl .
```

Requires Go 1.24 or newer. The CLI uses `go.yaml.in/yaml/v4` to validate Compose YAML while pinning image references.

## Usage

Global flags go before the command:

```bash
sidractl [--dir DIR] [--runtime auto|docker|podman] [--overlay FILE] COMMAND
```

- `--dir` defaults to `SIDRACTL_DEPLOY_DIR`, then the current directory or its
  `deploy/self-hosting` child, then walks up to six parent directories.
- `--overlay` may be repeated to add a Compose overlay such as
  `docker-compose.proxy.yml`.
- `--runtime auto` prefers Docker Compose and falls back to Podman Compose /
  `podman-compose`.

### Commands

| Command | What it does |
|---|---|
| `init --domain HOST [--force]` | Writes `.env` with locally generated secrets. Refuses to overwrite unless forced. |
| `install [--domain HOST] [--force]` | Creates `.env` when needed, validates it, then runs `compose up -d`. |
| `doctor [--skip-compose] [--fix]` | Checks the runtime, Compose file, `.env`, required secrets, domain, Compose config and Linux memory overcommit. `--fix` enables overcommit when disabled. |
| `status` | `compose ps` for the deployment. |
| `logs [--tail N] [--follow] [SERVICE]` | Streams service or project logs. |
| `start` / `stop` / `restart` | Start in the background, stop, or restart the services. |
| `upgrade [--tag TAG] [--no-pull]` | Pulls images, applies the image tag and recreates services. |
| `rollback [--tag TAG] [--no-pull]` | Returns to the tag recorded before the last upgrade. |
| `backup [--out DIR] [--keep N]` | Dumps PostgreSQL with `pg_dump --format=custom` into a timestamped file. `--keep N` removes older SIDRA dumps after a successful backup; `0` keeps all files. |
| `restore FILE --yes` | Runs `pg_restore --clean --if-exists` against the live database. Requires explicit confirmation. |
| `search reindex [--api-url URL] [--no-wait]` | Rebuilds every search index through the Admin API. Set `SIDRA_ADMIN_API_KEY` to an admin API key with `GUILD_LOOKUP` permission. Uses HTTPS except for HTTP loopback URLs. |
| `config validate` | Runs `compose config --quiet` and loads the deployment `.env`. |

Examples:

```bash
sidractl --dir /srv/sidra init --domain chat.example.com
sidractl --dir /srv/sidra doctor
sudo sidractl --dir /srv/sidra doctor --fix
sidractl --dir /srv/sidra install
sidractl --dir /srv/sidra upgrade --tag v2
sidractl --dir /srv/sidra rollback
sidractl --dir /srv/sidra backup --out /srv/backups
sidractl --dir /srv/sidra backup --out /srv/backups --keep 7
sidractl --dir /srv/sidra restore /srv/backups/sidra-postgres-20261025-120000.dump --yes
SIDRA_ADMIN_API_KEY=... sidractl --dir /srv/sidra search reindex
SIDRA_ADMIN_API_KEY=... sidractl --dir /srv/sidra search reindex --no-wait
```

## Safety behaviour

- `init` and `install` never overwrite an existing `.env` without `--force`.
  Generated files are written with owner-only permissions on POSIX systems.
- Every generated secret is random and local to the instance. Nothing is copied
  from Fluxer or from another SIDRA deployment.
- `upgrade` records the previous tag in `.sidractl/state.json` (mode `0600`).
  `rollback` reads that file; `--tag` can override it when the file is absent.
- `backup` refuses to overwrite: it uses an exclusive create with a timestamped
  name and removes a partial dump if `pg_dump` fails.
- `restore` refuses to run without `--yes` and logs the database target before
  replacing it.
- On Linux, `doctor` warns when memory overcommit is disabled. It only writes
  `/etc/sysctl.d/61-sidra-overcommit.conf` and applies the setting when invoked
  with `--fix`; run that command with `sudo`.
- Search rebuilds use `SIDRA_ADMIN_API_KEY` from the environment; the CLI does
  not store or print the key.
- Compose interpolates the same `.env` for manual and CLI-managed deployments.
  Docker and Podman Compose use `--env-file`; `podman-compose` relies on the
  `.env` file in the project directory.

## Not implemented yet

- Automated upgrade health gates (the CLI currently reports Compose's exit
  status only).
- Volume-level object storage backup; `backup` covers PostgreSQL, which is the
  authoritative relational store. SeaweedFS/CDN objects should be backed up at
  the storage layer.
- `uninstall`, `takeover`, invites, users and branding helpers from `rexctl`.
  They are intentionally out of scope until their API and product rules are
  audited for SIDRA.
