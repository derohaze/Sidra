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
sidractl [--dir DIR] [--runtime auto|docker|podman] [--project-name NAME] [--overlay FILE] COMMAND
```

- `--dir` defaults to `SIDRACTL_DEPLOY_DIR`, then the current directory or its
  `deploy/self-hosting` child, then walks up to six parent directories.
- `--overlay` may be repeated to add a Compose overlay such as
  `docker-compose.proxy.yml`.
- `--runtime auto` prefers Docker Compose and falls back to Podman Compose /
  `podman-compose`.
- `--project-name` overrides the Compose project name, which lets separate
  deployment directories run side by side.

### Commands

| Command | What it does |
|---|---|
| `init --domain HOST [--force]` | Writes `.env` with locally generated secrets. Refuses to overwrite unless forced. |
| `install [--domain HOST] [--force] [--voice-tcp-port PORT --voice-udp-port PORT]` | Creates `.env` when needed, validates it, then runs `compose up -d`. A new deployment with `--project-name` automatically selects an available LiveKit port pair unless both ports are supplied. |
| `doctor [--skip-compose] [--fix]` | Checks the runtime, Compose file, `.env`, required secrets, domain, Compose config and Linux memory overcommit. `--fix` enables overcommit when disabled. |
| `status` | `compose ps` for the deployment. |
| `logs [--tail N] [--follow] [SERVICE]` | Streams service or project logs. |
| `start` / `stop` / `restart` | Start in the background, stop, or restart the services. |
| `upgrade [--tag TAG] [--no-pull]` | Pulls images, applies the image tag and recreates services. |
| `rollback [--tag TAG] [--no-pull]` | Returns to the tag recorded before the last upgrade. |
| `backup [--out DIR] [--keep N] [--jobs N]` | Dumps PostgreSQL to a timestamped archive. The default custom archive is single-process; `--jobs 2` or higher uses PostgreSQL's parallel directory format. `--keep N` removes older SIDRA archives after a successful backup; `0` keeps all files. |
| `auto-upgrade [status|on|off]` | Shows or changes the optional daily cron schedule. It is off by default. Scheduled runs make a PostgreSQL backup before pulling/recreating SIDRA and record logs and exit status under `.sidractl/`. |
| `restore FILE --yes` | Runs `pg_restore --clean --if-exists` against the live database. Requires explicit confirmation. |
| `search reindex [--api-url URL] [--no-wait]` | Rebuilds every search index through the Admin API. Set `SIDRA_ADMIN_API_KEY` to an admin API key with `GUILD_LOOKUP` permission. Uses HTTPS except for HTTP loopback URLs. |
| `config validate` | Runs `compose config --quiet` and loads the deployment `.env`. |
| `use [FOLDER]` | Shows the selected deployment or sets the default for the current OS account. |

Examples:

```bash
sidractl --dir /srv/sidra init --domain chat.example.com
sidractl --dir /srv/sidra doctor
sudo sidractl --dir /srv/sidra doctor --fix
sidractl --dir /srv/sidra install
sidractl --dir /srv/sidra-second --project-name sidra-second install --domain chat.example.com
sidractl --dir /srv/sidra-second --project-name sidra-second install --domain chat.example.com --voice-tcp-port 7883 --voice-udp-port 7884
sidractl --dir /srv/sidra upgrade --tag v2
sidractl --dir /srv/sidra rollback
sidractl --dir /srv/sidra backup --out /srv/backups
sidractl --dir /srv/sidra backup --out /srv/backups --keep 7
sidractl --dir /srv/sidra backup --out /srv/backups --jobs 4 --keep 7
sidractl --dir /srv/sidra restore /srv/backups/sidra-postgres-20261025-120000.dump --yes
sidractl --dir /srv/sidra auto-upgrade status
sidractl --dir /srv/sidra auto-upgrade on --at 04:00
sidractl --dir /srv/sidra auto-upgrade off
sidractl use /srv/sidra
SIDRA_ADMIN_API_KEY=... sidractl --dir /srv/sidra search reindex
SIDRA_ADMIN_API_KEY=... sidractl --dir /srv/sidra search reindex --no-wait
```

## Safety behaviour

- `init` and `install` never overwrite an existing `.env` without `--force`.
  Generated files are written with owner-only permissions on POSIX systems.
- Every generated secret is random and local to the instance. Nothing is copied
  from Fluxer or from another SIDRA deployment.
- `init` generates a stable RSA key for signed ActivityPub unfurl requests. Keep
  `SIDRA_ACTIVITY_PUB_PRIVATE_KEY_BASE64` private and unchanged across restarts;
  Compose passes it only to the unfurl shard. Existing `.env` files may leave it
  unset until the operator provisions a key.
- `upgrade` records the previous tag in `.sidractl/state.json` (mode `0600`).
  `rollback` reads that file; `--tag` can override it when the file is absent.
- `install` remembers the deployment as the current account's default. `use FOLDER`
  selects another existing deployment; an explicit `--dir`,
  `SIDRACTL_DEPLOY_DIR`, or deployment found from the current directory takes
  precedence. The registry is stored in the current account's configuration
  directory and does not alter deployment files.
- `backup` refuses to overwrite: it uses an exclusive create with a timestamped
  name and removes a partial dump if `pg_dump` fails. Parallel archives are
  copied through the running PostgreSQL container and can be restored with the
  same `restore` command.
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
- `auto-upgrade` writes only a marked cron entry for the selected deployment,
  staggers the local run time by a stable domain hash, and leaves schedules for
  other projects untouched. It runs as the current user; ensure that user can
  access the selected Docker or Podman runtime. The command reports Compose
  failures and preserves a PostgreSQL backup, but it does not run an application
  level health gate or automatically restore the database.

## Not implemented yet

- Automated application-level upgrade health gates and automatic image rollback.
- Volume-level object storage backup; `backup` covers PostgreSQL, which is the
  authoritative relational store. SeaweedFS/CDN objects should be backed up at
  the storage layer.
- `uninstall`, `takeover`, invites, users and branding helpers from `rexctl`.
  They are intentionally out of scope until their API and product rules are
  audited for SIDRA.
