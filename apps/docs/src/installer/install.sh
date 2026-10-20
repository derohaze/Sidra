#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
#
# Sidra self-hosting installer and upgrader for Linux and macOS.
#
# Three modes, one file:
#
#   default     Check the host, download the stack files, write .env with every
#               value the stack requires, start the containers.
#   --update    Upgrade an instance that already exists. Record the running
#               images, back up, refresh the stack files, pull, recreate, verify.
#   --rollback  Put the images and the stack files of the last recorded upgrade
#               back.
#
# Why one script and not a separate upgrader: an upgrade needs the host checks,
# the stack download, the readiness poll and the health probe that the install
# already has. A second script either copies them or drifts from them, and
# the operator has two downloads and two checksums to verify instead of one.
# The modes share one contract, one digest and one set of exit codes.
#
# This file is also the procedure. Every step of the upgrade includes the command
# an operator types to do that step by hand, and the reason the step exists.
#
# Read this file before you run it. The default mode writes .env, which holds
# every secret the instance has. The upgrade generates a secret only for a key
# the refreshed stack requires that .env does not hold, and rewrites no
# secret. The only value either upgrade mode ever replaces in .env is
# SIDRA_IMAGE_TAG, and only during a rollback that moves off a pinned tag.
#
# Rewriting a secret in .env against volumes that already exist is the one thing
# this script could do that an operator cannot undo. A fresh POSTGRES_PASSWORD
# does not open the existing postgres-data volume, and the instance never starts
# again. Every path below is built so that no run can reach that state.
#
# Exit codes:
#   0    success
#   1    usage error
#   2    unmet prerequisite
#   3    refused to overwrite existing state
#   4    a download failed
#   5    secret generation failed
#   6    the stack did not come up
#   7    a backup failed
#   130  interrupted

set -eu

# The C locale keeps the character ranges in the validation patterns byte based.
# Under a UTF-8 locale a-z also matches uppercase and accented letters.
LC_ALL=C
export LC_ALL

SIDRA_RAW_BASE='https://raw.githubusercontent.com/onsidra/sidra'
SIDRA_INSTALLER_URL='https://onsidra.com/install.sh'
SIDRA_STACK_PATH='deploy/self-hosting'
SIDRA_MIN_ENGINE='24.0.0'
# Podman numbers its releases on its own scale, so the Docker Engine floor says
# nothing about it. 5.0 is the first release that runs this stack's compose file
# as written, healthcheck conditions and all.
SIDRA_MIN_PODMAN='5.0.0'
SIDRA_MIN_COMPOSE='2.20.2'
# Every overlay this script downloads uses the !override or !reset tag, which
# Compose 2.24.4 reads. A stack that loads none runs on the lower minimum, so the
# higher one is required only once COMPOSE_FILE names more than one file.
SIDRA_MIN_COMPOSE_OVERLAY='2.24.4'
SIDRA_READY_TIMEOUT=600
SIDRA_READY_INTERVAL=5
SIDRA_READY_REPORT=30
SIDRA_VAPID_ATTEMPTS=8
SIDRA_SEC1_HEADER='30770201010420'
SIDRA_INSPECT_FORMAT='{{index .Config.Labels "com.docker.compose.service"}} {{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}} {{.State.ExitCode}}'

# The image that copies volumes and measures them. Pinned, because an upgrade
# that reaches for a moving tag to take its backup has one more thing that can
# change under it.
SIDRA_HELPER_IMAGE='alpine:3.22'

# Names inside a record directory. A record is one upgrade: what was running,
# what the stack files said, and the backup taken before the images moved.
SIDRA_RECORD_PREFIX='record-'
SIDRA_IMAGES_FILE='images'
SIDRA_TAG_FILE='image-tag'
SIDRA_DUMP_FILE='sidra.dump'

# Free space demanded before a volume copy, as a percentage of the measured
# volume size. A backup that fills the disk it writes to takes the instance down
# with it.
SIDRA_VOLUME_HEADROOM=110

# The keys .env holds, in the order they are written. The installer iterates
# these two lists, so a key that leaves a list is a key the installer stops
# writing. The docs CI parses the same text and compares it against
# deploy/self-hosting/.env.example.

sidra_non_secret_keys() {
	cat <<'KEYS'
SIDRA_DOMAIN domain
SIDRA_PUBLIC_SCHEME literal https
SIDRA_PUBLIC_PORT literal 443
SIDRA_VAPID_EMAIL email
SIDRA_IMAGE_TAG image_tag
SIDRA_S3_ACCESS_KEY literal sidra
LIVEKIT_API_KEY literal sidra
KEYS
}

sidra_secret_keys() {
	cat <<'KEYS'
POSTGRES_PASSWORD hex
MEILI_MASTER_KEY hex
SIDRA_S3_SECRET_KEY hex
SIDRA_SUDO_MODE_SECRET hex
SIDRA_CONNECTION_INITIATION_SECRET hex
SIDRA_PROFILE_PSEUDONYM_SECRET hex
SIDRA_GATEWAY_RPC_AUTH_TOKEN hex
SIDRA_ERLANG_COOKIE hex
SIDRA_MEDIA_PROXY_SECRET_KEY hex
SIDRA_MEDIA_PROXY_UPLOAD_RELAY_SECRET_BASE64 base64
SIDRA_ADMIN_SECRET_KEY_BASE hex
SIDRA_ADMIN_OAUTH_CLIENT_SECRET hex
LIVEKIT_API_SECRET hex
SIDRA_SETUP_TOKEN hex
SIDRA_VAPID_PUBLIC_KEY vapid_public
SIDRA_VAPID_PRIVATE_KEY vapid_private
KEYS
}

sidra_stack_files() {
	cat <<'FILES'
docker-compose.yml
docker-compose.proxy.yml
tunnel.compose.yml
external-object-store.compose.yml
Caddyfile
.env.example
FILES
}

sidra_compose_names() {
	cat <<'NAMES'
compose.yaml
compose.yml
docker-compose.yml
docker-compose.yaml
NAMES
}

sidra_compose_name_in() {
	for sidra_candidate in $(sidra_compose_names); do
		if [ -e "$1/$sidra_candidate" ]; then
			printf '%s' "$sidra_candidate"
			return 0
		fi
	done
	return 1
}

sidra_compose_base='docker-compose.yml'
sidra_compose_base_from=''

sidra_placed_name() {
	if [ "$1" = 'docker-compose.yml' ]; then
		printf '%s' "$sidra_compose_base"
	else
		printf '%s' "$1"
	fi
}

# The file Compose bind-mounts from the working directory, with the service that
# mounts it.
#
# Compose decides whether to recreate a container by comparing its configuration.
# The contents of a bind-mounted file are not part of that comparison, so a
# changed Caddyfile survives docker compose up -d with the old bytes still loaded
# in the running container. The service has to be restarted by name.
#
# By hand, after a refresh that changed the file:
#   docker compose restart edge
sidra_mounted_files() {
	cat <<'MOUNTS'
Caddyfile edge
MOUNTS
}

# The volumes an upgrade copies, and the reason the rest are absent.
#
# postgres-data is not here because the dump supersedes it. A custom-format dump
# restores into the major version that wrote it or a newer one, a tarball of the
# data directory restores only into the major that wrote it, and taking both
# doubles the downtime and the disk for a strictly weaker artifact.
#
# valkey-data and nats-data hold queued work, not records. Losing them drops
# scheduled bulk deletions and background jobs, which is degradation rather than
# loss, and the upgrade never removes a volume, so nothing here can lose them.
#
# meilisearch-data rebuilds on the next API start, edge-data is one certificate
# request, edge-config is rewritten by Caddy on every start.
#
# seaweedfs-data is the one that matters. It holds every upload, avatar, report
# and harvest, and nothing else in the stack can recreate any of it.
sidra_backup_volumes() {
	cat <<'VOLUMES'
seaweedfs-data
VOLUMES
}

sidra_usage() {
	cat <<'USAGE'
Usage: sh install.sh --domain <host> [options]
       sh install.sh --update [options]
       sh install.sh --rollback [options]

Options:
  --domain <host>          Hostname the instance answers on. Prompted when absent.
  --email <address>        Contact email for web push. Default admin@<domain>.
  --engine <command>       Container engine to drive. Default docker, or podman
                           when docker is absent or does not answer.
  --dir <path>             Working directory. Default ~/sidra, or the working
                           directory itself when --update or --rollback is given
                           and it holds an instance.
  --ref <git ref>          Ref the stack files come from. Default: the image tag,
                           and main when that tag is v1 or latest.
  --image-tag <tag>        Image tag the stack runs. Default v1.
  --tls bundled|proxy      Certificate mode. Default bundled.
  --edge-bind <addr:port>  Plain HTTP bind under --tls proxy. Default 127.0.0.1:8080.
  --non-interactive        Never prompt. A missing required value is an error.
  --dry-run                Print the plan. Change nothing.
  --no-start               Write everything and skip $sidra_engine compose up -d.
  --update                 Upgrade: record, back up, refresh, pull, recreate, verify.
  --rollback               Restore the images and stack files of the last record.
  --backup-dir <path>      Where records go. Default <dir>/backups.
  --no-volume-backup       Take the database dump and skip the uploads copy.
  --no-volume-compression  Copy the uploads as a plain .tar. Faster, larger.
  --skip-backup-accept-data-loss
                           Upgrade with no backup at all. Losable data is lost.
  --allow-root             Permit running as root.
  --help                   Print this text.
USAGE
}

sidra_say() {
	printf '%s\n' "$1"
}

sidra_say_first_run() {
	sidra_say 'Open it and enter this setup token to create the admin account:'
	sidra_say ''
	sidra_say "  $(sidra_env_scalar SIDRA_SETUP_TOKEN)"
	sidra_say ''
}

sidra_fail() {
	printf '%s\n' "$2" >&2
	exit "$1"
}

sidra_bad_usage() {
	printf '%s\n\n' "$1" >&2
	sidra_usage >&2
	exit 1
}

sidra_take_value() {
	if [ "$2" -lt 2 ]; then
		sidra_bad_usage "$1 needs a value."
	fi
	case $3 in
		''|--*) sidra_bad_usage "$1 needs a value." ;;
	esac
}

sidra_scratch=''
sidra_record=''

sidra_cleanup() {
	if [ -n "$sidra_scratch" ] && [ -d "$sidra_scratch" ]; then
		rm -rf "$sidra_scratch"
	fi
}

sidra_on_signal() {
	sidra_cleanup
	if [ -n "$sidra_record" ] && [ -d "$sidra_record" ]; then
		printf 'Interrupted. The backup and the version record are in %s.\n' "$sidra_record" >&2
	else
		printf 'Interrupted. The stack files and .env are left as they were.\n' >&2
	fi
	exit 130
}

trap sidra_cleanup EXIT
trap sidra_on_signal INT
trap sidra_on_signal HUP
trap sidra_on_signal TERM

opt_domain=''
opt_email=''
opt_dir=''
opt_engine=''
sidra_engine='docker'
sidra_engine_label='Docker Engine'
opt_ref=''
opt_image_tag='v1'
opt_tls='bundled'
opt_edge_bind='127.0.0.1:8080'
opt_non_interactive=0
opt_dry_run=0
opt_no_start=0
opt_update=0
opt_rollback=0
opt_backup_dir=''
opt_no_volume_backup=0
opt_no_volume_compression=0
opt_skip_backup=0
opt_allow_root=0

sidra_self=''
if [ -f "$0" ]; then
	case $0 in
		/*) sidra_self=$0 ;;
		*) sidra_self="$(pwd)/$0" ;;
	esac
fi
sidra_self_args=''
for sidra_arg in "$@"; do
	sidra_self_args="$sidra_self_args '$(printf '%s' "$sidra_arg" | sed "s/'/'\\\\''/g")'"
done

while [ $# -gt 0 ]; do
	case $1 in
		--domain)
			sidra_take_value '--domain' $# "${2:-}"
			opt_domain=$2
			shift 2
			;;
		--email)
			sidra_take_value '--email' $# "${2:-}"
			opt_email=$2
			shift 2
			;;
		--engine)
			sidra_take_value '--engine' $# "${2:-}"
			opt_engine=$2
			shift 2
			;;
		--dir)
			sidra_take_value '--dir' $# "${2:-}"
			opt_dir=$2
			shift 2
			;;
		--ref)
			sidra_take_value '--ref' $# "${2:-}"
			opt_ref=$2
			shift 2
			;;
		--image-tag)
			sidra_take_value '--image-tag' $# "${2:-}"
			opt_image_tag=$2
			shift 2
			;;
		--tls)
			sidra_take_value '--tls' $# "${2:-}"
			opt_tls=$2
			shift 2
			;;
		--edge-bind)
			sidra_take_value '--edge-bind' $# "${2:-}"
			opt_edge_bind=$2
			shift 2
			;;
		--backup-dir)
			sidra_take_value '--backup-dir' $# "${2:-}"
			opt_backup_dir=$2
			shift 2
			;;
		--non-interactive)
			opt_non_interactive=1
			shift
			;;
		--dry-run)
			opt_dry_run=1
			shift
			;;
		--no-start)
			opt_no_start=1
			shift
			;;
		--update)
			opt_update=1
			shift
			;;
		--rollback)
			opt_rollback=1
			shift
			;;
		--no-volume-backup)
			opt_no_volume_backup=1
			shift
			;;
		--no-volume-compression)
			opt_no_volume_compression=1
			shift
			;;
		--skip-backup-accept-data-loss)
			opt_skip_backup=1
			shift
			;;
		--allow-root)
			opt_allow_root=1
			shift
			;;
		--help)
			sidra_usage
			exit 0
			;;
		*)
			sidra_bad_usage "Unknown option $1."
			;;
	esac
done

# An upgrade acts on an instance that already exists, and the directory holding
# one is recognisable: a compose file with content, an .env beside it, and at
# least one SIDRA_ key in that .env. Taking the working directory when it holds
# those is what an operator standing in their own instance means, and it is the
# only case where the default is not ~/sidra.
#
# The SIDRA_ test is what keeps this off somebody else's stack. A compose file
# and an .env together describe every Compose project there is, and an upgrade
# replaces the stack files in the directory it acts on, so a looser test would
# overwrite a project that has nothing to do with Sidra.
#
# An install writes a new instance, so it never adopts the working directory.
if [ -z "$opt_dir" ]; then
	sidra_here_compose=$(sidra_compose_name_in "$(pwd)" || true)
	if { [ "$opt_update" -eq 1 ] || [ "$opt_rollback" -eq 1 ]; } &&
		[ -n "$sidra_here_compose" ] && [ -s "$(pwd)/$sidra_here_compose" ] &&
		[ -e "$(pwd)/.env" ] && grep -q '^SIDRA_' "$(pwd)/.env" 2>/dev/null; then
		opt_dir="$(pwd)"
		sidra_say "Acting on the instance in $opt_dir, the working directory. Pass --dir to name another."
	else
		if [ -n "${HOME:-}" ]; then
			opt_dir="$HOME/sidra"
		else
			opt_dir="$(pwd)/sidra"
		fi
		if [ "$opt_update" -eq 1 ] || [ "$opt_rollback" -eq 1 ]; then
			sidra_say "The working directory holds no instance, so this acts on $opt_dir. Pass --dir to name another."
		fi
	fi
fi
case $opt_dir in
	/*) ;;
	*) opt_dir="$(pwd)/$opt_dir" ;;
esac

if [ -z "$opt_backup_dir" ]; then
	opt_backup_dir="$opt_dir/backups"
fi
case $opt_backup_dir in
	/*) ;;
	*) opt_backup_dir="$(pwd)/$opt_backup_dir" ;;
esac

sidra_docker_hint() {
	if [ "$(uname -s)" = 'Darwin' ]; then
		printf '%s' 'Install Docker Desktop from https://docs.docker.com/desktop/setup/install/mac-install/.'
		return 0
	fi
	if command -v apt-get >/dev/null 2>&1; then
		printf '%s' 'On Debian and Ubuntu, follow https://docs.docker.com/engine/install/ and install docker-ce with docker-compose-plugin. The distribution docker.io package ships no Compose plugin.'
		return 0
	fi
	if grep -qE '^ID="?fedora"?$' /etc/os-release 2>/dev/null; then
		printf '%s' 'On Fedora, install Podman and Docker Compose with dnf install -y podman docker-compose, then start the Podman API socket with systemctl --user enable --now podman.socket. podman compose runs docker-compose ahead of podman-compose, which lacks commands this script runs.'
		return 0
	fi
	if command -v dnf >/dev/null 2>&1; then
		printf '%s' 'On RHEL and derivatives, follow https://docs.docker.com/engine/install/ and install docker-ce with docker-compose-plugin.'
		return 0
	fi
	if command -v zypper >/dev/null 2>&1; then
		printf '%s' 'On openSUSE, install the docker and docker-compose packages with zypper, then enable the docker service.'
		return 0
	fi
	if command -v pacman >/dev/null 2>&1; then
		printf '%s' 'On Arch Linux, install the docker and docker-compose packages with pacman, then enable the docker service.'
		return 0
	fi
	if command -v apk >/dev/null 2>&1; then
		printf '%s' 'On Alpine Linux, install the docker and docker-cli-compose packages with apk, then enable the docker service.'
		return 0
	fi
	printf '%s' 'Follow https://docs.docker.com/engine/install/ for this distribution.'
}

sidra_host_tool_hint() {
	if [ "$(uname -s)" = 'Darwin' ]; then
		printf '%s' "Install $1 with Homebrew."
		return 0
	fi
	if command -v apt-get >/dev/null 2>&1; then
		printf '%s' "Install it with apt-get install -y $1."
		return 0
	fi
	if command -v dnf >/dev/null 2>&1; then
		printf '%s' "Install it with dnf install -y $1."
		return 0
	fi
	if command -v zypper >/dev/null 2>&1; then
		printf '%s' "Install it with zypper install -y $1."
		return 0
	fi
	if command -v pacman >/dev/null 2>&1; then
		printf '%s' "Install it with pacman -S $1."
		return 0
	fi
	if command -v apk >/dev/null 2>&1; then
		printf '%s' "Install it with apk add $1."
		return 0
	fi
	printf '%s' "Install $1 with the package manager of this distribution."
}

sidra_version_field() {
	printf '%s' "$1" | cut -d. -f"$2"
}

sidra_version_ge() {
	sidra_vg_index=1
	while [ "$sidra_vg_index" -le 3 ]; do
		sidra_vg_left=$(sidra_version_field "$1" "$sidra_vg_index")
		sidra_vg_right=$(sidra_version_field "$2" "$sidra_vg_index")
		case $sidra_vg_left in
			''|*[!0-9]*) sidra_vg_left=0 ;;
		esac
		case $sidra_vg_right in
			''|*[!0-9]*) sidra_vg_right=0 ;;
		esac
		if [ "$sidra_vg_left" -gt "$sidra_vg_right" ]; then
			return 0
		fi
		if [ "$sidra_vg_left" -lt "$sidra_vg_right" ]; then
			return 1
		fi
		sidra_vg_index=$((sidra_vg_index + 1))
	done
	return 0
}

sidra_engine_version=''
sidra_compose_version=''

# Every engine that speaks the Docker CLI reports itself as "<name> version X".
# Docker says "Docker version 28.0.0, build ...", Podman says "podman version
# 5.8.4", and the podman-docker shim answers as Podman under the name docker.
# Reading the name as well as the number is what lets the floor below belong to
# the engine actually in use, because Podman's 5.x is not Docker's 5.x.
sidra_resolve_engine() {
	if [ -n "$opt_engine" ]; then
		sidra_engine=$opt_engine
	elif command -v docker >/dev/null 2>&1; then
		sidra_engine='docker'
		if command -v podman >/dev/null 2>&1 && ! docker info >/dev/null 2>&1 && podman info >/dev/null 2>&1; then
			sidra_engine='podman'
			sidra_say 'docker does not answer and podman does, so this run drives podman. Pass --engine docker to use docker instead.'
		fi
	elif command -v podman >/dev/null 2>&1; then
		sidra_engine='podman'
	else
		sidra_fail 2 "Neither docker nor podman is installed. $(sidra_docker_hint)"
	fi
	if ! command -v "$sidra_engine" >/dev/null 2>&1; then
		sidra_fail 2 "$sidra_engine is not installed. Pass --engine with the command that drives your containers."
	fi
}

sidra_preflight() {
	if [ "$opt_allow_root" -eq 0 ] && [ "$(id -u)" -eq 0 ]; then
		sidra_fail 2 'Running as root. Use an account in the docker group, or pass --allow-root.'
	fi
	sidra_resolve_engine
	sidra_engine_report=$($sidra_engine --version 2>/dev/null)
	sidra_engine_kind=$(printf '%s\n' "$sidra_engine_report" | sed -n 's/^\([A-Za-z][A-Za-z]*\) version .*/\1/p' | tr 'A-Z' 'a-z')
	sidra_engine_version=$(printf '%s\n' "$sidra_engine_report" | sed -n 's/^[A-Za-z][A-Za-z]* version v\{0,1\}\([0-9][0-9.]*\).*/\1/p')
	if [ -z "$sidra_engine_version" ]; then
		sidra_fail 2 "Cannot read the engine version from $sidra_engine. It answered \"$sidra_engine_report\" to --version."
	fi
	case $sidra_engine_kind in
		podman)
			sidra_engine_label='Podman'
			sidra_min_engine=$SIDRA_MIN_PODMAN
			;;
		*)
			sidra_engine_label='Docker Engine'
			sidra_min_engine=$SIDRA_MIN_ENGINE
			;;
	esac
	if ! sidra_version_ge "$sidra_engine_version" "$sidra_min_engine"; then
		sidra_fail 2 "$sidra_engine_label $sidra_engine_version. Sidra needs $sidra_engine_label $sidra_min_engine or newer. $(sidra_docker_hint)"
	fi
	if ! $sidra_engine compose version >/dev/null 2>&1; then
		sidra_fail 2 "$sidra_engine has no compose subcommand. $(sidra_docker_hint)"
	fi
	if $sidra_engine compose version 2>/dev/null | grep -q '^podman-compose version'; then
		sidra_fail 2 "$sidra_engine compose runs podman-compose, which lacks compose ps -a and compose config --images that this script runs. $(sidra_docker_hint)"
	fi
	sidra_compose_version=$($sidra_engine compose version --short 2>/dev/null | sed -n 's/^v\{0,1\}\([0-9][0-9.]*\).*/\1/p')
	if [ -z "$sidra_compose_version" ]; then
		sidra_fail 2 "Cannot read the Compose version from $sidra_engine compose version --short."
	fi
	if ! sidra_version_ge "$sidra_compose_version" "$SIDRA_MIN_COMPOSE"; then
		sidra_fail 2 "$sidra_engine_label $sidra_engine_version with Compose $sidra_compose_version. Sidra needs Compose $SIDRA_MIN_COMPOSE or newer."
	fi
	if ! $sidra_engine info >/dev/null 2>&1; then
		sidra_fail 2 "$sidra_engine does not answer. Start it and run this again."
	fi
	if ! command -v curl >/dev/null 2>&1; then
		sidra_fail 2 "curl is not installed. $(sidra_host_tool_hint curl)"
	fi
	if ! command -v openssl >/dev/null 2>&1; then
		sidra_fail 2 "openssl is not installed. $(sidra_host_tool_hint openssl)"
	fi
	sidra_say "$sidra_engine_label $sidra_engine_version with Compose $sidra_compose_version."
}

sidra_valid_domain() {
	case $1 in
		''|*[!a-z0-9.-]*) return 1 ;;
		.*|-*|*.|*-) return 1 ;;
		*..*) return 1 ;;
	esac
	case $1 in
		*.*) return 0 ;;
	esac
	return 1
}

sidra_valid_email() {
	case $1 in
		*@*@*) return 1 ;;
		@*|*@) return 1 ;;
		*' '*) return 1 ;;
		*@*) return 0 ;;
	esac
	return 1
}

sidra_valid_edge_bind() {
	case $1 in
		*:*) ;;
		*) return 1 ;;
	esac
	sidra_bind_port=${1##*:}
	sidra_bind_host=${1%:*}
	case $sidra_bind_port in
		''|*[!0-9]*) return 1 ;;
	esac
	case $sidra_bind_host in
		''|*' '*) return 1 ;;
	esac
	return 0
}

sidra_prompt() {
	sidra_prompt_label=$1
	sidra_prompt_tries=0
	sidra_prompt_value=''
	while [ "$sidra_prompt_tries" -lt 3 ]; do
		printf '%s: ' "$sidra_prompt_label" >&2
		if ! read -r sidra_prompt_value; then
			return 1
		fi
		if [ -n "$sidra_prompt_value" ]; then
			return 0
		fi
		sidra_prompt_tries=$((sidra_prompt_tries + 1))
	done
	return 1
}

sidra_sha256() {
	openssl dgst -sha256 < "$1" | awk '{print $NF}'
}

sidra_drop_scratch() {
	sidra_cleanup
	sidra_scratch=''
}

sidra_refresh_installer() {
	[ -z "${SIDRA_INSTALLER_REFRESHED:-}" ] || return 0
	[ -n "$sidra_self" ] || return 0
	sidra_self_dir=$(dirname "$sidra_self")
	if [ "$opt_dry_run" -eq 1 ]; then
		sidra_open_scratch "${TMPDIR:-/tmp}"
	elif [ -w "$sidra_self_dir" ]; then
		sidra_open_scratch "$sidra_self_dir"
	else
		sidra_say "$sidra_self_dir is not writable, so this run cannot check $sidra_self against $SIDRA_INSTALLER_URL and goes on with it."
		return 0
	fi
	if ! curl -fsSL --proto '=https' --tlsv1.2 -o "$sidra_scratch/install.sh.sha256" "$SIDRA_INSTALLER_URL.sha256"; then
		sidra_say "Could not reach $SIDRA_INSTALLER_URL.sha256, so this run goes on with $sidra_self."
		sidra_drop_scratch
		return 0
	fi
	sidra_published=$(awk 'NR == 1 {print $1}' "$sidra_scratch/install.sh.sha256")
	case $sidra_published in
		''|*[!0-9a-f]*) sidra_fail 4 "$SIDRA_INSTALLER_URL.sha256 holds no sha256 digest. Nothing was changed." ;;
	esac
	if [ "$(sidra_sha256 "$sidra_self")" = "$sidra_published" ]; then
		sidra_drop_scratch
		return 0
	fi
	if ! curl -fsSL --proto '=https' --tlsv1.2 -o "$sidra_scratch/install.sh" "$SIDRA_INSTALLER_URL"; then
		sidra_fail 4 "Download failed for $SIDRA_INSTALLER_URL. Nothing was changed."
	fi
	if [ "$(sidra_sha256 "$sidra_scratch/install.sh")" != "$sidra_published" ]; then
		sidra_fail 4 "$SIDRA_INSTALLER_URL does not match the digest in $SIDRA_INSTALLER_URL.sha256. Nothing was changed."
	fi
	sidra_say "$sidra_self differs from the installer $SIDRA_INSTALLER_URL serves. The stack files an upgrade downloads can require .env keys that only the current installer writes."
	if [ "$opt_dry_run" -eq 1 ]; then
		sidra_say 'The run asks to replace it with the current installer before it changes anything. The plan below is the one this copy would follow.'
		sidra_drop_scratch
		return 0
	fi
	if [ "$opt_non_interactive" -eq 1 ] || [ ! -t 0 ]; then
		sidra_fail 3 "Nothing was changed. Download the current installer and run it:
  curl -fsSLO $SIDRA_INSTALLER_URL"
	fi
	printf 'Replace %s with the current installer and run that? [y/N] ' "$sidra_self" >&2
	sidra_answer=''
	read -r sidra_answer || true
	case $sidra_answer in
		y|Y|yes|Yes|YES) ;;
		*) sidra_fail 3 "Kept $sidra_self. Nothing was changed. Read the current installer at $SIDRA_INSTALLER_URL and run it once it is in place." ;;
	esac
	if [ -x "$sidra_self" ]; then
		chmod +x "$sidra_scratch/install.sh"
	fi
	mv "$sidra_scratch/install.sh" "$sidra_self"
	sidra_drop_scratch
	sidra_say "Replaced $sidra_self. Running it."
	SIDRA_INSTALLER_REFRESHED=1
	export SIDRA_INSTALLER_REFRESHED
	eval "exec sh \"\$sidra_self\" $sidra_self_args"
}

sidra_resolve_values() {
	if [ "$opt_update" -eq 1 ] || [ "$opt_rollback" -eq 1 ]; then
		return 0
	fi
	if [ -z "$opt_domain" ]; then
		if [ "$opt_non_interactive" -eq 1 ] || [ "$opt_dry_run" -eq 1 ] || [ ! -t 0 ]; then
			sidra_bad_usage '--domain is required.'
		fi
		sidra_prompt 'Hostname the instance answers on' || sidra_fail 1 'No hostname given.'
		opt_domain=$sidra_prompt_value
	fi
	sidra_valid_domain "$opt_domain" || sidra_bad_usage "--domain $opt_domain is not a lowercase hostname. Give a bare hostname such as chat.example.com."
	if [ -n "$opt_email" ]; then
		sidra_valid_email "$opt_email" || sidra_bad_usage "--email $opt_email is not an address."
	fi
}

sidra_validate_options() {
	case $opt_tls in
		bundled|proxy) ;;
		*) sidra_bad_usage "--tls takes bundled or proxy, not $opt_tls." ;;
	esac
	case $opt_ref in
		*' '*|*/../*|../*|*/..) sidra_bad_usage "--ref $opt_ref is not a git ref." ;;
	esac
	case $opt_image_tag in
		''|*' '*|*/*) sidra_bad_usage "--image-tag $opt_image_tag is not an image tag." ;;
	esac
	if [ "$opt_tls" = 'proxy' ]; then
		sidra_valid_edge_bind "$opt_edge_bind" || sidra_bad_usage "--edge-bind $opt_edge_bind is not an address and port."
	fi
	if [ "$opt_update" -eq 1 ] && [ "$opt_rollback" -eq 1 ]; then
		sidra_bad_usage '--update and --rollback do not combine.'
	fi
	if [ "$opt_no_start" -eq 1 ] && { [ "$opt_update" -eq 1 ] || [ "$opt_rollback" -eq 1 ]; }; then
		sidra_bad_usage '--no-start belongs to an install. An upgrade that does not recreate is not an upgrade.'
	fi
	if [ "$opt_skip_backup" -eq 1 ] && [ "$opt_update" -eq 0 ]; then
		sidra_bad_usage '--skip-backup-accept-data-loss belongs to --update.'
	fi
	if [ "$opt_no_volume_backup" -eq 1 ] && [ "$opt_update" -eq 0 ]; then
		sidra_bad_usage '--no-volume-backup belongs to --update.'
	fi
	if [ "$opt_skip_backup" -eq 1 ] && [ "$opt_no_volume_backup" -eq 1 ]; then
		sidra_bad_usage '--skip-backup-accept-data-loss already skips the volume copy.'
	fi
	if [ "$opt_no_volume_compression" -eq 1 ] && [ "$opt_update" -eq 0 ]; then
		sidra_bad_usage '--no-volume-compression belongs to --update.'
	fi
	if [ "$opt_no_volume_compression" -eq 1 ] && { [ "$opt_skip_backup" -eq 1 ] || [ "$opt_no_volume_backup" -eq 1 ]; }; then
		sidra_bad_usage '--no-volume-compression changes the volume copy, which this run skips.'
	fi
}

sidra_ref_for_tag() {
	case $1 in
		v1|latest) printf 'main' ;;
		*) printf '%s' "$1" ;;
	esac
}

# The images come from SIDRA_IMAGE_TAG and the stack files come from a git ref.
# A release tags its images and its commit with the same CalVer string, so a
# pinned tag names the commit that holds its compose files. The moving tags v1
# and latest map to main, which can run ahead of the v1 images.
sidra_resolve_ref() {
	[ -z "$opt_ref" ] || return 0
	if [ "$opt_update" -eq 1 ] || [ "$opt_rollback" -eq 1 ]; then
		opt_ref=$(sidra_ref_for_tag "$(sidra_env_value SIDRA_IMAGE_TAG)")
	else
		opt_ref=$(sidra_ref_for_tag "$opt_image_tag")
	fi
	if [ -z "$opt_ref" ]; then
		sidra_fail 3 "$opt_dir/.env declares no SIDRA_IMAGE_TAG, so no ref can be derived. Pass --ref."
	fi
	case $opt_ref in
		*' '*|*/../*|../*|*/..) sidra_fail 3 "SIDRA_IMAGE_TAG is $opt_ref, which is not a git ref. Pass --ref." ;;
	esac
}

sidra_print_plan() {
	sidra_say 'Plan:'
	sidra_say "  directory     $opt_dir"
	sidra_say "  ref           $opt_ref"
	sidra_say "  image tag     $opt_image_tag"
	sidra_say "  tls           $opt_tls"
	if [ "$opt_tls" = 'proxy' ]; then
		sidra_say "  edge bind     $opt_edge_bind"
	fi
	sidra_say "  domain        $opt_domain"
	sidra_plan_non_secret=$(sidra_non_secret_keys | wc -l | tr -d ' ')
	if [ -n "$opt_email" ]; then
		sidra_say "  email         $opt_email"
	else
		sidra_say "  email         admin@$opt_domain, derived by compose"
		sidra_plan_non_secret=$((sidra_plan_non_secret - 1))
	fi
	if [ "$opt_no_start" -eq 1 ]; then
		sidra_say '  action        download the stack files, write .env, leave the stack stopped'
	else
		sidra_say '  action        download the stack files, write .env, start the stack'
	fi
	sidra_say "  .env keys     $sidra_plan_non_secret non-secret values and $(sidra_secret_keys | wc -l | tr -d ' ') secrets"
	sidra_say '  files         docker-compose.yml docker-compose.proxy.yml tunnel.compose.yml Caddyfile .env.example'
	if [ -e "$opt_dir/.env" ]; then
		sidra_say "  note          $opt_dir/.env exists. A run without --update refuses it."
	fi
	sidra_say 'Nothing is written. Drop --dry-run to run this.'
}

# The scratch directory sits beside the files it will become, so the rename that
# puts a downloaded file in place is a rename within one filesystem and cannot
# leave a half-written file behind. The dry run passes a temporary parent
# instead, because it renames nothing.
sidra_open_scratch() {
	mkdir -p "$1"
	sidra_scratch="$1/.sidra-install.$$"
	rm -rf "$sidra_scratch"
	mkdir -m 700 "$sidra_scratch"
}

# By hand, for one file:
#   curl -fsSL https://raw.githubusercontent.com/onsidra/sidra/main/deploy/self-hosting/docker-compose.yml -o docker-compose.yml
#
# The files come from a git ref and the images come from SIDRA_IMAGE_TAG. The
# ref is derived from the tag unless --ref names one. A pinned CalVer tag names
# the commit its images were built from, so its compose file asks only for
# variables those images read and pins only images the release built. The moving
# tags v1 and latest map to main, and main's compose file can run ahead of the v1
# images until the image builds are dispatched again.
sidra_fetch_stack() {
	sidra_say "Downloading the stack files from ref $opt_ref."
	sidra_stack_files > "$sidra_scratch/files"
	while read -r sidra_file; do
		[ -n "$sidra_file" ] || continue
		sidra_part="$sidra_scratch/$sidra_file.part"
		if ! curl -fsSL --proto '=https' --tlsv1.2 -o "$sidra_part" "$SIDRA_RAW_BASE/$opt_ref/$SIDRA_STACK_PATH/$sidra_file"; then
			sidra_fail 4 "Download failed for $sidra_file at ref $opt_ref. Pass --ref to name the ref the stack files come from."
		fi
		if [ ! -s "$sidra_part" ]; then
			sidra_fail 4 "Downloaded $sidra_file is empty."
		fi
		if [ "$sidra_file" = 'docker-compose.yml' ] && ! grep -q '^services:' "$sidra_part"; then
			sidra_fail 4 "The docker-compose.yml downloaded from $opt_ref holds no services block."
		fi
	done < "$sidra_scratch/files"
}

# Every file lands only after all of them arrive, so a failed download leaves the
# directory on the set it already had.
#
# None of these files is part of an image, and all four are read from the working
# directory, so docker compose pull never updates any of them. That is why an
# upgrade refreshes them itself.
#
# A refreshed docker-compose.yml can declare a variable the running .env does not
# define. Compose writes ${NAME:?message} for a variable the stack requires and
# stops with that message until .env sets it, and ${NAME:-default} for one that
# needs nothing from the operator. Every optional override ships commented out in
# .env.example, so a new required key is the only kind that asks for an edit.
sidra_place_stack() {
	while read -r sidra_file; do
		[ -n "$sidra_file" ] || continue
		mv "$sidra_scratch/$sidra_file.part" "$opt_dir/$(sidra_placed_name "$sidra_file")"
	done < "$sidra_scratch/files"
	rm -f "$sidra_scratch/all-services"
	sidra_say "Stack files in $opt_dir are at ref $opt_ref."
}

sidra_compose_project() {
	if [ -n "${COMPOSE_PROJECT_NAME:-}" ]; then
		printf '%s' "$COMPOSE_PROJECT_NAME"
		return 0
	fi
	sed -n 's/^name: *//p' "$opt_dir/$sidra_compose_base" | head -n 1
}

sidra_project=''

sidra_set_project() {
	sidra_project=$(sidra_compose_project)
	if [ -z "$sidra_project" ]; then
		sidra_fail 2 "$sidra_compose_base in $opt_dir declares no project name, so the volume names cannot be derived."
	fi
}

# A second install reuses the volumes of the first, because the compose project
# name is fixed. Those volumes hold the old secrets, so the new .env never opens
# them and the stack starts into an authentication loop.
sidra_check_volumes() {
	sidra_project=$(sidra_compose_project)
	if [ -z "$sidra_project" ]; then
		return 0
	fi
	$sidra_engine volume ls -q --filter "label=com.docker.compose.project=$sidra_project" > "$sidra_scratch/volumes" 2>/dev/null || return 0
	if [ -s "$sidra_scratch/volumes" ]; then
		sidra_fail 3 "Docker already holds volumes for the $sidra_project project. They hold the secrets of an earlier install, and this .env does not open them. Run install.sh --update in the directory that holds that instance, or remove the volumes with $sidra_engine volume rm before you install again."
	fi
}

sidra_base64url() {
	openssl base64 -A | tr '+/' '-_' | tr -d '='
}

sidra_vapid_public=''
sidra_vapid_private=''

# The VAPID pair is the one secret in .env that no random draw produces.
# SIDRA_VAPID_PUBLIC_KEY is base64url of the 65-byte uncompressed P-256 point
# and SIDRA_VAPID_PRIVATE_KEY is base64url of its 32-byte scalar. The stack
# requires both even when nobody enables browser notifications.
#
# By hand:
#   openssl ecparam -name prime256v1 -genkey -noout -out vapid.pem
#   openssl ec -in vapid.pem -outform DER | od -An -tx1 -N7 | tr -d ' \n'
#   The line above must print 30770201010420. Any other value means a short
#   scalar, so delete vapid.pem and draw again before going on.
#   openssl ec -in vapid.pem -outform DER | tail -c +8 | head -c 32 | openssl base64 -A | tr '+/' '-_' | tr -d '='
#   openssl ec -in vapid.pem -pubout -outform DER | tail -c 65 | openssl base64 -A | tr '+/' '-_' | tr -d '='
#
# The private key is 43 characters and the public key is 87.
#
# LibreSSL trims a leading zero byte off the SEC1 private key, which shifts the
# scalar and yields a well formed value that no push service accepts. The header
# check rejects that key and the loop draws another one.
sidra_generate_vapid() {
	sidra_vapid_try=1
	while [ "$sidra_vapid_try" -le "$SIDRA_VAPID_ATTEMPTS" ]; do
		openssl ecparam -name prime256v1 -genkey -noout -out "$sidra_scratch/vapid.pem" 2>/dev/null
		openssl ec -in "$sidra_scratch/vapid.pem" -outform DER -out "$sidra_scratch/vapid.der" 2>/dev/null
		openssl ec -in "$sidra_scratch/vapid.pem" -pubout -outform DER -out "$sidra_scratch/vapid.pub.der" 2>/dev/null
		sidra_vapid_header=$(od -An -tx1 -N7 < "$sidra_scratch/vapid.der" | tr -d ' \n')
		if [ "$sidra_vapid_header" = "$SIDRA_SEC1_HEADER" ]; then
			sidra_vapid_private=$(tail -c +8 "$sidra_scratch/vapid.der" | head -c 32 | sidra_base64url)
			sidra_vapid_public=$(tail -c 65 "$sidra_scratch/vapid.pub.der" | sidra_base64url)
			rm -f "$sidra_scratch/vapid.pem" "$sidra_scratch/vapid.der" "$sidra_scratch/vapid.pub.der"
			if [ ${#sidra_vapid_private} -eq 43 ] && [ ${#sidra_vapid_public} -eq 87 ]; then
				return 0
			fi
			return 1
		fi
		sidra_vapid_try=$((sidra_vapid_try + 1))
	done
	return 1
}

# The same file by hand, which is what this function does in one pass:
#
#   cp .env.example .env
#   chmod 600 .env
#
# Then set SIDRA_DOMAIN, the one value only the operator knows. SIDRA_VAPID_EMAIL
# is optional, and compose derives admin@SIDRA_DOMAIN while it is unset. The five
# other non-secret keys in the list above ship correct in .env.example and need no
# edit.
#
# Every secret in .env.example contains the literal CHANGE_ME, apart from
# SIDRA_SETUP_TOKEN, which sits there as a commented line. A key whose name
# ends in _BASE64 takes openssl rand -base64 32, every other key takes
# openssl rand -hex 32, and the VAPID pair comes from the generator above.
#
# Under --tls proxy, COMPOSE_FILE and SIDRA_EDGE_BIND already sit in
# .env.example as commented lines, so by hand they are uncommented rather than
# added.
sidra_write_env() {
	sidra_env_tmp="$sidra_scratch/env"
	sidra_old_umask=$(umask)
	umask 077
	: > "$sidra_env_tmp"
	sidra_non_secret_keys > "$sidra_scratch/non-secret-keys"
	while read -r sidra_key sidra_kind sidra_literal; do
		[ -n "$sidra_key" ] || continue
		case $sidra_kind in
			domain) sidra_value=$opt_domain ;;
			email)
				[ -n "$opt_email" ] || continue
				sidra_value=$opt_email
				;;
			image_tag) sidra_value=$opt_image_tag ;;
			literal) sidra_value=$sidra_literal ;;
			*) sidra_fail 5 "Unknown non-secret kind $sidra_kind for $sidra_key." ;;
		esac
		printf '%s=%s\n' "$sidra_key" "$sidra_value" >> "$sidra_env_tmp"
	done < "$sidra_scratch/non-secret-keys"
	if [ "$opt_tls" = 'proxy' ]; then
		printf 'COMPOSE_FILE=%s\n' 'docker-compose.yml:docker-compose.proxy.yml' >> "$sidra_env_tmp"
		printf 'SIDRA_EDGE_BIND=%s\n' "$opt_edge_bind" >> "$sidra_env_tmp"
	fi
	sidra_secret_keys > "$sidra_scratch/secret-keys"
	while read -r sidra_key sidra_kind; do
		[ -n "$sidra_key" ] || continue
		case $sidra_kind in
			hex) sidra_value=$(openssl rand -hex 32) ;;
			base64) sidra_value=$(openssl rand -base64 32) ;;
			vapid_public) sidra_value=$sidra_vapid_public ;;
			vapid_private) sidra_value=$sidra_vapid_private ;;
			*) sidra_fail 5 "Unknown secret kind $sidra_kind for $sidra_key." ;;
		esac
		if [ -z "$sidra_value" ]; then
			sidra_fail 5 "Generated an empty value for $sidra_key."
		fi
		printf '%s=%s\n' "$sidra_key" "$sidra_value" >> "$sidra_env_tmp"
	done < "$sidra_scratch/secret-keys"
	mv "$sidra_env_tmp" "$opt_dir/.env"
	chmod 600 "$opt_dir/.env"
	umask "$sidra_old_umask"
}

sidra_stack_ready() {
	: > "$sidra_scratch/not-ready"
	$sidra_engine compose ps -aq > "$sidra_scratch/ids" 2>/dev/null || return 1
	[ -s "$sidra_scratch/ids" ] || return 1
	xargs $sidra_engine inspect --format "$SIDRA_INSPECT_FORMAT" < "$sidra_scratch/ids" > "$sidra_scratch/state" 2>/dev/null || return 1
	sidra_ready=1
	sidra_init_done=0
	sidra_ready_count=0
	sidra_service_count=0
	while read -r sidra_service sidra_status sidra_health sidra_code; do
		[ -n "$sidra_service" ] || continue
		sidra_stack_defines_service "$sidra_service" || continue
		sidra_service_count=$((sidra_service_count + 1))
		case $sidra_status in
			running)
				case $sidra_health in
					healthy|none) sidra_ready_count=$((sidra_ready_count + 1)) ;;
					*)
						printf '%s running (%s)\n' "$sidra_service" "$sidra_health" >> "$sidra_scratch/not-ready"
						sidra_ready=0
						;;
				esac
				;;
			exited)
				if [ "$sidra_service" = 'seaweedfs-init' ] && [ "$sidra_code" = '0' ]; then
					sidra_init_done=1
					sidra_ready_count=$((sidra_ready_count + 1))
				else
					printf '%s exited (%s)\n' "$sidra_service" "$sidra_code" >> "$sidra_scratch/not-ready"
					sidra_ready=0
				fi
				;;
			*)
				printf '%s %s\n' "$sidra_service" "$sidra_status" >> "$sidra_scratch/not-ready"
				sidra_ready=0
				;;
		esac
	done < "$sidra_scratch/state"
	if [ "$sidra_ready" -eq 0 ]; then
		return 1
	fi
	if [ "$sidra_init_done" -eq 1 ]; then
		return 0
	fi
	if sidra_stack_defines_service 'seaweedfs-init'; then
		printf 'seaweedfs-init has not completed\n' >> "$sidra_scratch/not-ready"
		sidra_service_count=$((sidra_service_count + 1))
		return 1
	fi
	return 0
}

sidra_not_ready_detail() {
	if [ -s "$sidra_scratch/not-ready" ]; then
		printf 'These services are not ready:\n%s' "$(sed 's/^/  /' "$sidra_scratch/not-ready")"
	else
		printf '%s' "$sidra_engine compose reports no container state for this project."
	fi
}

# Readiness comes from Compose state, which is local and authoritative.
#
# By hand:
#   docker compose ps
#
# Every service reads running or healthy except seaweedfs-init, which reads
# exited (0) because it is a one-shot bucket initialiser.
sidra_wait_ready() {
	sidra_waited=0
	sidra_reported=0
	sidra_ready_count=0
	sidra_service_count=0
	while [ "$sidra_waited" -lt "$SIDRA_READY_TIMEOUT" ]; do
		if sidra_stack_ready; then
			return 0
		fi
		sleep "$SIDRA_READY_INTERVAL"
		sidra_waited=$((sidra_waited + SIDRA_READY_INTERVAL))
		if [ "$((sidra_waited - sidra_reported))" -ge "$SIDRA_READY_REPORT" ]; then
			sidra_reported=$sidra_waited
			sidra_say "$sidra_ready_count of $sidra_service_count services are ready."
		fi
	done
	return 1
}

sidra_env_value() {
	sed -n "s/^$1=\\(.*\\)\$/\\1/p" "$opt_dir/.env" | head -n 1
}

# The origin browsers use. .env states it outright when SIDRA_PUBLIC_ORIGIN is
# set, and Compose otherwise builds the same string from the scheme, the domain
# and the port, dropping a port that is the default for its scheme.
#
# Compose expands a ${...} reference inside an .env value and this script does
# not, so a SIDRA_PUBLIC_ORIGIN written that way is skipped rather than printed
# back with the braces still in it. The three names below say the same address,
# so the derived string is the right one to fall back to.
#
# By hand:
#   grep -E '^SIDRA_(PUBLIC_ORIGIN|PUBLIC_SCHEME|DOMAIN|PUBLIC_PORT)=' .env
sidra_public_origin() {
	sidra_origin=$(sidra_env_value SIDRA_PUBLIC_ORIGIN)
	case $sidra_origin in
		*'${'*)
			printf '%s\n' 'SIDRA_PUBLIC_ORIGIN in .env holds a ${...} reference. This script does not expand those, so the address below comes from SIDRA_PUBLIC_SCHEME, SIDRA_DOMAIN and SIDRA_PUBLIC_PORT instead.' >&2
			sidra_origin=''
			;;
	esac
	if [ -n "$sidra_origin" ]; then
		printf '%s' "${sidra_origin%/}"
		return 0
	fi
	sidra_origin_host=$(sidra_env_value SIDRA_DOMAIN)
	if [ -z "$sidra_origin_host" ]; then
		return 0
	fi
	sidra_origin_scheme=$(sidra_env_value SIDRA_PUBLIC_SCHEME)
	if [ -z "$sidra_origin_scheme" ]; then
		sidra_origin_scheme='https'
	fi
	sidra_origin_port=$(sidra_env_value SIDRA_PUBLIC_PORT)
	if [ -z "$sidra_origin_port" ]; then
		sidra_origin_suffix=''
	else
		case $sidra_origin_scheme:$sidra_origin_port in
			http:80|https:443) sidra_origin_suffix='' ;;
			*) sidra_origin_suffix=":$sidra_origin_port" ;;
		esac
	fi
	printf '%s://%s%s' "$sidra_origin_scheme" "$sidra_origin_host" "$sidra_origin_suffix"
}

# The public probe is informational. A host behind hairpin NAT cannot always
# reach its own hostname, and a false failure there would be worse than no probe.
# It asks the origin .env advertises, so an instance on a non-default port is
# probed where it actually answers.
sidra_probe() {
	sidra_probe_origin=$1
	sidra_probe_authority=${sidra_probe_origin#*://}
	sidra_probe_host=${sidra_probe_authority%%:*}
	case $sidra_probe_origin in
		http://*) sidra_probe_port='80' ;;
		*) sidra_probe_port='443' ;;
	esac
	case $sidra_probe_authority in
		*:*) sidra_probe_port=${sidra_probe_authority##*:} ;;
	esac
	sidra_probe_code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 "$sidra_probe_origin/_health" 2>/dev/null || true)
	if [ -z "$sidra_probe_code" ]; then
		sidra_probe_code='000'
	fi
	if [ "$sidra_probe_code" = '200' ]; then
		sidra_say "$sidra_probe_origin/_health answers 200."
		return 0
	fi
	sidra_say "$sidra_probe_origin/_health answers $sidra_probe_code from this host. Check the DNS record for $sidra_probe_host and inbound port $sidra_probe_port."
}

# The keys a refreshed stack requires that an .env written by an older installer
# does not hold. Only keys with no state anywhere else are here. A value like
# POSTGRES_PASSWORD is matched by a password stored inside the database, so
# minting a new one locks the stack out of its own data and it is not listed.
#
# CHANGE_ME counts as absent. .env.example shipped the relay secret with that
# value for a while, and nothing read it until the API began refusing to start
# on a value under 32 bytes.
sidra_upgrade_secret_keys() {
	cat <<'KEYS'
SIDRA_ERLANG_COOKIE hex
SIDRA_MEDIA_PROXY_UPLOAD_RELAY_SECRET_BASE64 base64
SIDRA_PROFILE_PSEUDONYM_SECRET hex
KEYS
}

# One key written into .env, through a temporary file that replaces the whole
# file at once.
#
# Appending is not an option. A .env whose last line has no newline takes an
# appended line onto the end of that line instead, which reads as one key whose
# value ends in the name of the next, and destroys the secret that was there.
# awk ends every line it prints, so reading the file and writing it back gives
# the missing newline as a side effect.
#
# The replacement is a rename, so an interrupt leaves the old file whole rather
# than a truncated one, and this runs before the record exists.
sidra_env_set() {
	sidra_old_umask=$(umask)
	umask 077
	awk -v sidra_k="$1" -v sidra_v="$2" '
		index($0, sidra_k "=") == 1 && !sidra_done {print sidra_k "=" sidra_v; sidra_done = 1; next}
		{print}
		END {if (!sidra_done) print sidra_k "=" sidra_v}
	' "$opt_dir/.env" > "$sidra_scratch/env.set"
	if [ ! -s "$sidra_scratch/env.set" ]; then
		umask "$sidra_old_umask"
		sidra_fail 5 "Rewriting $1 into .env produced an empty file. Nothing was written."
	fi
	if ! grep -q "^$1=" "$sidra_scratch/env.set"; then
		umask "$sidra_old_umask"
		sidra_fail 5 "Rewriting $1 into .env did not write that key. Nothing was written."
	fi
	mv "$sidra_scratch/env.set" "$opt_dir/.env"
	chmod 600 "$opt_dir/.env"
	umask "$sidra_old_umask"
}

# Step 0 of an upgrade: mint the values the refreshed stack requires.
#
# Compose stops on a ${NAME:?} it cannot resolve, so a key the running .env does
# not hold fails every command this script runs before it reaches the step that
# would have reported it. Writing the value first is what makes the rest of the
# run possible, and a generated secret is as good as a hand-written one for
# every key listed above.
#
# This runs before the record, so the .env the record saves is the one that
# works and a rollback does not reintroduce the gap.
# The keys the run would write, one per line, without writing any of them. The
# plan and the run read the same list, so a plan cannot describe a run that does
# something else.
sidra_missing_required_secrets() {
	sidra_upgrade_secret_keys > "$sidra_scratch/upgrade-keys"
	while read -r sidra_key sidra_kind; do
		[ -n "$sidra_key" ] || continue
		sidra_current=$(sidra_env_value "$sidra_key")
		case ${sidra_current:-} in
			''|CHANGE_ME) printf '%s\n' "$sidra_key" ;;
		esac
	done < "$sidra_scratch/upgrade-keys"
}

sidra_fill_required_secrets() {
	sidra_upgrade_secret_keys > "$sidra_scratch/upgrade-keys"
	while read -r sidra_key sidra_kind; do
		[ -n "$sidra_key" ] || continue
		sidra_current=$(sidra_env_value "$sidra_key")
		case ${sidra_current:-} in
			''|CHANGE_ME) ;;
			*) continue ;;
		esac
		case $sidra_kind in
			hex) sidra_new=$(openssl rand -hex 32) ;;
			base64) sidra_new=$(openssl rand -base64 32) ;;
			*) sidra_fail 5 "Unknown secret kind $sidra_kind for $sidra_key." ;;
		esac
		[ -n "$sidra_new" ] || sidra_fail 5 "Generated an empty value for $sidra_key."
		sidra_env_set "$sidra_key" "$sidra_new"
		sidra_say "Wrote $sidra_key into .env. The refreshed stack requires it and this instance held no usable value."
	done < "$sidra_scratch/upgrade-keys"
}

sidra_require_instance() {
	if [ ! -e "$opt_dir/.env" ]; then
		sidra_fail 2 "No .env in $opt_dir. That directory holds no instance. Run install.sh with neither --update nor --rollback to set one up."
	fi
	sidra_resolve_compose_base
	if [ ! -e "$opt_dir/$sidra_compose_base" ]; then
		if [ -n "$sidra_compose_base_from" ]; then
			sidra_fail 2 "$sidra_compose_base_from names $sidra_compose_base first, and $opt_dir/$sidra_compose_base is not there. Put that file back, or name the file the instance runs on first in COMPOSE_FILE."
		fi
		sidra_fail 2 "No compose file in $opt_dir. Compose looks for compose.yaml, compose.yml, docker-compose.yml and docker-compose.yaml there, and that directory holds none of them, so it does not hold an instance."
	fi
	if [ ! -s "$opt_dir/$sidra_compose_base" ]; then
		sidra_fail 2 "$opt_dir/$sidra_compose_base is empty. A redirect that captured a failed download leaves that, and Compose refuses an empty compose file. Put the file back from a backup or from the record of the last upgrade, then run this again."
	fi
	if [ "$sidra_compose_base" != 'docker-compose.yml' ]; then
		sidra_say "Compose loads $sidra_compose_base in $opt_dir, so the stack's docker-compose.yml is written to that name."
	fi
}

# Compose reads COMPOSE_FILE from .env and loads every file it names before it
# answers anything, so one file the directory does not hold fails every docker
# compose command run in it. What Compose prints for that is a single stat line
# that names neither COMPOSE_FILE nor .env.
#
# Two of the files this script downloads sit in .env.example as a COMPOSE_FILE
# line to uncomment, so an instance set up before this script existed can hold
# the line and not the file. An upgrade reads the running images before it
# refreshes the stack files, so such an instance stops on the first step and no
# re-run gets any further.
#
# The line stays. Without the file it names the edge container binds 80 and 443
# and requests its own certificate.
#
# By hand:
#   grep COMPOSE_FILE .env
# A value as Compose reads it: no surrounding quotes, no carriage return from an
# editor that writes CRLF, no trailing blanks. Reading it any other way invents a
# filename the operator cannot see and refuses a run that would have worked.
sidra_env_scalar() {
	sidra_scalar=$(sidra_env_value "$1" | tr -d '\r')
	sidra_scalar=${sidra_scalar%"${sidra_scalar##*[! 	]}"}
	case $sidra_scalar in
		\"*\") sidra_scalar=${sidra_scalar#\"}; sidra_scalar=${sidra_scalar%\"} ;;
		"'"*"'") sidra_scalar=${sidra_scalar#"'"}; sidra_scalar=${sidra_scalar%"'"} ;;
	esac
	printf '%s' "$sidra_scalar"
}

sidra_compose_value() {
	eval "sidra_cv=\${$1:-}"
	if [ -z "$sidra_cv" ]; then
		sidra_cv=$(sidra_env_scalar "$1")
	fi
	printf '%s' "$sidra_cv"
}

sidra_read_compose_setting() {
	sidra_compose_file=${COMPOSE_FILE:-}
	sidra_compose_from="the environment"
	if [ -z "$sidra_compose_file" ]; then
		sidra_compose_file=$(sidra_env_scalar COMPOSE_FILE)
		sidra_compose_from="$opt_dir/.env"
	fi
	sidra_path_sep=${COMPOSE_PATH_SEPARATOR:-}
	if [ -z "$sidra_path_sep" ]; then
		sidra_path_sep=$(sidra_env_scalar COMPOSE_PATH_SEPARATOR)
	fi
	if [ -z "$sidra_path_sep" ]; then
		sidra_path_sep=':'
	fi
}

sidra_resolve_compose_base() {
	sidra_read_compose_setting
	sidra_compose_base_from=''
	sidra_rest=$sidra_compose_file
	while [ -n "$sidra_rest" ]; do
		sidra_name=${sidra_rest%%"$sidra_path_sep"*}
		case $sidra_rest in
			*"$sidra_path_sep"*) sidra_rest=${sidra_rest#*"$sidra_path_sep"} ;;
			*) sidra_rest='' ;;
		esac
		[ -n "$sidra_name" ] || continue
		sidra_compose_base=${sidra_name#./}
		sidra_compose_base=${sidra_compose_base#"$opt_dir"/}
		sidra_compose_base_from="COMPOSE_FILE from $sidra_compose_from"
		break
	done
	if [ -z "$sidra_compose_base_from" ]; then
		sidra_compose_base=$(sidra_compose_name_in "$opt_dir" || printf '%s' 'docker-compose.yml')
		return 0
	fi
	case $sidra_compose_base in
		*/*) sidra_fail 2 "$sidra_compose_base_from names $sidra_name first, and that file is not directly in $opt_dir. This script refreshes only the files in the directory it acts on, so the upgrade would leave the file Compose loads on the old stack. Move it into $opt_dir and name it there, or upgrade by hand." ;;
	esac
}

sidra_overlay_absence() {
	case $1 in
		external-object-store.compose.yml) printf '%s' 'Without it the bundled seaweedfs starts again and api, worker and media-proxy wait for it.' ;;
		*) printf '%s' "Without $1 the edge container binds 80 and 443 and requests its own certificate." ;;
	esac
}

sidra_require_compose_files() {
	sidra_read_compose_setting
	[ -n "$sidra_compose_file" ] || return 0
	sidra_compose_count=0
	sidra_rest=$sidra_compose_file
	while [ -n "$sidra_rest" ]; do
		case $sidra_rest in
			*"$sidra_path_sep"*)
				sidra_name=${sidra_rest%%"$sidra_path_sep"*}
				sidra_rest=${sidra_rest#*"$sidra_path_sep"}
				;;
			*)
				sidra_name=$sidra_rest
				sidra_rest=''
				;;
		esac
		[ -n "$sidra_name" ] || continue
		case $sidra_name in
			/*) sidra_path=$sidra_name ;;
			*) sidra_path="$opt_dir/$sidra_name" ;;
		esac
		sidra_compose_count=$((${sidra_compose_count:-0} + 1))
		[ ! -e "$sidra_path" ] || continue
		if sidra_stack_files | grep -qxF "$sidra_name"; then
			sidra_fail 2 "COMPOSE_FILE from $sidra_compose_from names $sidra_name and $sidra_path is not there, so every $sidra_engine compose command in $opt_dir fails and this run stops before it changes anything. This script downloads $sidra_name, and an instance set up before it existed does not hold that file yet. Put it in place and run this again:
  curl -fsSL --proto '=https' --tlsv1.2 -o $sidra_path $SIDRA_RAW_BASE/$opt_ref/$SIDRA_STACK_PATH/$sidra_name
Leave the COMPOSE_FILE line as it is. $(sidra_overlay_absence "$sidra_name")"
		fi
		sidra_fail 2 "COMPOSE_FILE from $sidra_compose_from names $sidra_name and $sidra_path is not there, so every $sidra_engine compose command in $opt_dir fails. This script does not download $sidra_name. Put that file back, or take it out of the COMPOSE_FILE line."
	done
	if [ "$sidra_compose_count" -gt 1 ] &&
		! sidra_version_ge "$sidra_compose_version" "$SIDRA_MIN_COMPOSE_OVERLAY"; then
		sidra_fail 2 "COMPOSE_FILE from $sidra_compose_from loads $sidra_compose_count files and this host runs Compose $sidra_compose_version. Every overlay this script downloads uses the !override or !reset tag, which needs Compose $SIDRA_MIN_COMPOSE_OVERLAY or newer. Upgrade Compose, or load only $sidra_compose_base."
	fi
}

# One read-only Compose query, with what Compose printed on stderr kept.
#
# Compose loads the whole file set and interpolates every variable in it before
# it answers either query below. A file that is not there, a file it cannot
# read and a required variable .env does not set all fail at that point, and the
# stderr text is the only thing that says which of them it was.
#
# The query writes to files rather than through a pipe, because the status of a
# pipeline is the status of its last command and the query is not the last
# command.
sidra_compose_query() {
	sidra_query_status=0
	$sidra_engine compose config "$1" > "$sidra_scratch/compose-out" 2> "$sidra_scratch/compose-err" || sidra_query_status=$?
	return "$sidra_query_status"
}

# What Compose printed on the last query, indented one level for the caller.
sidra_compose_error() {
	if [ -s "$sidra_scratch/compose-err" ]; then
		sed "s/^/$1/" "$sidra_scratch/compose-err"
	else
		printf '%snothing\n' "$1"
	fi
}

# The image references the stack resolves to, one per line, deduplicated. Compose
# expands them from docker-compose.yml and .env, so this is the same resolution
# docker compose pull performs. It names the images, not the versions of them.
#
# By hand:
#   docker compose config --images
sidra_compose_images() {
	sidra_compose_query --images || return 1
	sort -u "$sidra_scratch/compose-out"
}

# The image ID each container was actually created from, against the reference
# Compose created it under.
#
# docker image inspect <reference> answers a different question: what that tag
# points at on this host now. The two disagree whenever a newer image already
# sits under a moving tag, which is the state an upgrade that pulled and then
# failed leaves behind, and that is the state the operator re-runs --update from.
# Reading the tag there records the image the stack is about to move to as the
# image it is moving from, and the rollback that follows puts back what is
# already running while reporting success.
#
# By hand:
#   docker compose ps -aq | xargs docker inspect --format '{{.Config.Image}} {{.Image}}'
# The text of a captured stream, indented one level for the caller, or a word
# saying there was none. A command that fails without printing is rarer than one
# that prints the reason, and both read the same way here.
sidra_indent_file() {
	if [ -s "$1" ]; then
		sed "s/^/$2/" "$1"
	else
		printf '%snothing\n' "$2"
	fi
}

sidra_running_image_ids() {
	if ! $sidra_engine compose ps -aq > "$sidra_scratch/containers" 2> "$sidra_scratch/ps-err"; then
		sidra_fail 2 "$sidra_engine compose ps failed in $opt_dir, so what is running cannot be read and the record would name no image ID at all. Compose printed:
$(sidra_indent_file "$sidra_scratch/ps-err" '  ')"
	fi
	[ -s "$sidra_scratch/containers" ] || return 0
	if ! xargs $sidra_engine inspect --format '{{.Config.Image}} {{.Image}}' \
		< "$sidra_scratch/containers" > "$sidra_scratch/inspected" 2> "$sidra_scratch/inspect-err"; then
		sidra_fail 2 "$sidra_engine inspect failed in $opt_dir, so the image ID under each reference cannot be read and a rollback would have nothing to go back to. Docker printed:
$(sidra_indent_file "$sidra_scratch/inspect-err" '  ')"
	fi
	sort -u "$sidra_scratch/inspected"
}

# The recorded ID for one reference, or nothing when no container uses it.
sidra_recorded_id_for() {
	awk -v sidra_want="$1" '$1 == sidra_want {print $2; exit}' "$sidra_scratch/running"
}

# Step 1 of an upgrade: record what is running before anything moves.
#
# SIDRA_IMAGE_TAG defaults to v1, which tracks the latest compatible release.
# The tag therefore reads v1 before and after the upgrade, and the image ID is
# the only thing that tells two releases apart. That is what makes this record
# the version history the stack does not otherwise keep, and what makes a
# rollback possible on a moving tag.
#
# The reference list comes from Compose and the ID under each reference comes
# from the container running it, for the reason in sidra_running_image_ids. A
# reference no container uses is recorded as `-`, which a rollback skips,
# because a version that was not running is not a version to go back to.
#
# By hand:
#   docker compose images
sidra_record_state() {
	sidra_running_image_ids > "$sidra_scratch/running"
	if ! sidra_compose_images > "$sidra_scratch/refs"; then
		sidra_fail 2 "$sidra_engine compose config --images failed in $opt_dir, so the running version cannot be recorded. Compose printed:
$(sidra_compose_error '  ')"
	fi
	if [ ! -s "$sidra_scratch/refs" ]; then
		sidra_fail 2 "$sidra_engine compose config --images returned nothing in $opt_dir, so the running version cannot be recorded. The stack files there declare no service with an image."
	fi
	sidra_prepare_record
	printf '%s\n' "$(sidra_env_value SIDRA_IMAGE_TAG)" > "$sidra_record/$SIDRA_TAG_FILE"
	: > "$sidra_record/$SIDRA_IMAGES_FILE"
	while read -r sidra_ref; do
		[ -n "$sidra_ref" ] || continue
		sidra_id=$(sidra_recorded_id_for "$sidra_ref")
		if [ -z "$sidra_id" ]; then
			sidra_id='-'
		fi
		printf '%s %s\n' "$sidra_ref" "$sidra_id" >> "$sidra_record/$SIDRA_IMAGES_FILE"
	done < "$sidra_scratch/refs"
	sidra_say "Recorded $(wc -l < "$sidra_record/$SIDRA_IMAGES_FILE" | tr -d ' ') image references in $sidra_record."
}

# .env and the stack files go into the record because nothing else regenerates
# them. .env holds every secret the instance was built with, so the record
# directory is created 700 and the copy is 600, and the record belongs wherever
# the operator already keeps secrets.
sidra_save_current_files() {
	cp -p "$opt_dir/.env" "$sidra_record/.env"
	chmod 600 "$sidra_record/.env"
	while read -r sidra_file; do
		[ -n "$sidra_file" ] || continue
		sidra_placed="$opt_dir/$(sidra_placed_name "$sidra_file")"
		if [ -s "$sidra_placed" ]; then
			cp -p "$sidra_placed" "$sidra_record/$sidra_file"
		elif [ -e "$sidra_placed" ]; then
			sidra_fail 7 "$sidra_placed is empty, so the record would hold a file a rollback could not use. Put the file back before upgrading."
		fi
	done < "$sidra_scratch/files"
}

sidra_postgres_running() {
	sidra_pg_id=$($sidra_engine compose ps -q postgres 2>/dev/null | head -n 1)
	[ -n "$sidra_pg_id" ] || return 1
	[ "$($sidra_engine inspect --format '{{.State.Status}}' "$sidra_pg_id" 2>/dev/null)" = 'running' ]
}

# Step 2 of an upgrade, and the part that gates the rest.
#
# api, worker, users-shard and messages-shard apply schema changes while they
# start, and starting an older image does not undo them. The dump taken before
# the pull is the only way back across a schema change.
#
# By hand:
#   docker compose exec -T postgres sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' > backups/sidra.dump
#
# The postgres container's POSTGRES_USER and POSTGRES_DB follow
# SIDRA_POSTGRES_USERNAME and SIDRA_POSTGRES_DATABASE, so the command needs no
# names. Keep -T. Without it Docker attaches a terminal to the command and the
# dump arrives corrupted, which is why the first five bytes are checked against
# the custom-format magic below rather than only the size.
#
# The dump runs against the live stack. pg_dump reads inside one transaction, so
# it sees a consistent database without stopping anything. The volume copy below
# has no equivalent and is why the stack stops there and not here.
#
# The volume copy measures its volume and refuses when the disk is short. This
# step does not, because the size of a custom-format dump is not knowable before
# pg_dump writes it. Point --backup-dir at a filesystem with room for the
# database.
# The bundled data stores are services in the stack file. An operator who points
# the stack at a database or an object store outside it takes those services out,
# and the two backup steps that reach into them then have nothing to reach. That
# is a supported shape rather than a fault, so each step says what it skipped and
# the upgrade goes on. Backing up a store outside the stack belongs to whoever
# runs it.
sidra_stack_defines_service() {
	if [ ! -f "$sidra_scratch/all-services" ]; then
		if ! sidra_compose_services > "$sidra_scratch/all-services"; then
			rm -f "$sidra_scratch/all-services"
			sidra_fail 6 "docker compose config --services failed in $opt_dir, so the services this stack defines cannot be read. Compose printed:
$(sidra_compose_error '  ')"
		fi
	fi
	grep -qxF "$1" "$sidra_scratch/all-services"
}

# The bundled postgres container takes POSTGRES_USER and POSTGRES_DB from
# SIDRA_POSTGRES_USERNAME and SIDRA_POSTGRES_DATABASE, and the image applies
# them only to an empty data directory. When those names point the apps at a
# database outside the stack, the bundled directory still holds the role and
# database it was first started with, so a dump that reads the container env asks
# for a role that is not there. The bundled service is idle in that shape and the
# dump skips it.
#
# By hand:
#   grep -E '^SIDRA_POSTGRES_(HOST|URL)=' .env
sidra_postgres_external() {
	sidra_pg_host=$(sidra_compose_value SIDRA_POSTGRES_HOST)
	if [ -n "$sidra_pg_host" ] && [ "$sidra_pg_host" != postgres ]; then
		return 0
	fi
	sidra_pg_url=$(sidra_compose_value SIDRA_POSTGRES_URL)
	[ -n "$sidra_pg_url" ] || return 1
	sidra_pg_url_host=${sidra_pg_url#*://}
	sidra_pg_url_host=${sidra_pg_url_host%%[/?]*}
	sidra_pg_url_host=${sidra_pg_url_host##*@}
	sidra_pg_url_host=${sidra_pg_url_host%%:*}
	[ "$sidra_pg_url_host" != postgres ]
}

sidra_dump_postgres() {
	if ! sidra_stack_defines_service postgres; then
		sidra_say 'Skipping the database dump. This stack defines no postgres service, so its database runs outside the stack and only the operator of that database can dump it.'
		return 0
	fi
	if sidra_postgres_external; then
		sidra_say 'Skipping the database dump. SIDRA_POSTGRES_HOST or SIDRA_POSTGRES_URL points the stack at a database outside it, so the bundled postgres service is idle and only the operator of that database can dump it.'
		return 0
	fi
	if ! sidra_postgres_running; then
		sidra_say 'Postgres is not running. Starting it for the dump.'
		if ! $sidra_engine compose up -d --wait postgres; then
			sidra_fail 7 "Postgres does not start in $opt_dir, so no dump can be taken."
		fi
	fi
	sidra_dump_path="$sidra_record/$SIDRA_DUMP_FILE"
	sidra_say 'Dumping the database.'
	if ! $sidra_engine compose exec -T postgres sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' > "$sidra_dump_path"; then
		rm -f "$sidra_dump_path"
		sidra_fail 7 'pg_dump failed. The instance is untouched.'
	fi
	if [ "$(head -c 5 "$sidra_dump_path")" != 'PGDMP' ]; then
		rm -f "$sidra_dump_path"
		sidra_fail 7 'The dump does not begin with the custom-format header. The instance is untouched.'
	fi
	sidra_say "Dumped the database to $sidra_dump_path."
}

# What the sizing container printed, indented one level for the caller.
sidra_volume_error() {
	if [ -s "$sidra_scratch/volume-err" ]; then
		sed "s/^/$1/" "$sidra_scratch/volume-err"
	else
		printf '%snothing\n' "$1"
	fi
}

sidra_volume_size_kb() {
	$sidra_engine run --rm -v "$1:/data:ro" "$SIDRA_HELPER_IMAGE" du -sk /data 2> "$sidra_scratch/volume-err" |
		awk 'NR==1 {print $1}'
}

sidra_free_kb() {
	df -Pk "$1" 2>/dev/null | awk 'NR==2 {print $4}'
}

sidra_start_stopped() {
	[ -s "$sidra_scratch/stopped" ] || return 0
	xargs $sidra_engine start < "$sidra_scratch/stopped" > /dev/null
}

# Step 2 continued: the volume copy.
#
# A live copy can catch a file mid-write, so the stack stops for it. The stack
# comes back up on the images it was already running before anything else
# happens, so a failure here leaves a working instance rather than a stopped one.
#
# By hand:
#   docker compose ps -q > running
#   docker compose stop
#   docker run --rm -v sidra_seaweedfs-data:/data -v "$PWD/backups:/backup" alpine tar czf /backup/seaweedfs-data.tgz -C /data .
#   xargs docker start < running
sidra_copy_volumes() {
	if ! sidra_stack_defines_service seaweedfs; then
		sidra_say 'Skipping the uploads copy. This stack defines no seaweedfs service, so its objects are outside the stack and only the operator of that store can copy them.'
		return 0
	fi
	sidra_backup_volumes > "$sidra_scratch/backup-volumes"
	: > "$sidra_scratch/copy-volumes"
	sidra_copy_any=0
	while read -r sidra_volume; do
		[ -n "$sidra_volume" ] || continue
		sidra_full="${sidra_project}_${sidra_volume}"
		if ! $sidra_engine volume inspect "$sidra_full" >/dev/null 2>&1; then
			sidra_fail 7 "The volume $sidra_full does not exist, so the uploads cannot be copied. The stack declares that volume, so this is a project name other than $sidra_project or a volume that was removed. Pass --no-volume-backup to take the database dump alone when the uploads of this instance live somewhere this script cannot reach."
		fi
		sidra_size=$(sidra_volume_size_kb "$sidra_full")
		case ${sidra_size:-} in
			''|*[!0-9]*)
				sidra_fail 7 "Cannot measure the volume $sidra_full, so the uploads copy cannot be sized. Pass --no-volume-backup to take the database dump alone. Docker printed:
$(sidra_volume_error '  ')" ;;
		esac
		sidra_free=$(sidra_free_kb "$sidra_record")
		case ${sidra_free:-} in
			''|*[!0-9]*) sidra_fail 7 "Cannot read the free space on $sidra_record." ;;
		esac
		sidra_need=$((sidra_size * SIDRA_VOLUME_HEADROOM / 100))
		if [ "$sidra_free" -lt "$sidra_need" ]; then
			sidra_fail 7 "$sidra_full holds $((sidra_size / 1024)) MB and $sidra_record has $((sidra_free / 1024)) MB free. Point --backup-dir at a filesystem with room, or pass --no-volume-backup to take the database dump alone."
		fi
		printf '%s\n' "$sidra_volume" >> "$sidra_scratch/copy-volumes"
		sidra_copy_any=1
	done < "$sidra_scratch/backup-volumes"
	if [ "$sidra_copy_any" -eq 0 ]; then
		return 0
	fi
	if [ "$opt_no_volume_compression" -eq 1 ]; then
		sidra_tar_flags='cf'
		sidra_tar_ext='tar'
	else
		sidra_tar_flags='czf'
		sidra_tar_ext='tgz'
	fi
	sidra_say 'Stopping the stack for a consistent copy of the uploads.'
	if ! $sidra_engine compose ps -q > "$sidra_scratch/stopped"; then
		sidra_fail 7 "$sidra_engine compose ps failed in $opt_dir, so the containers to start again after the copy cannot be read."
	fi
	if ! $sidra_engine compose stop; then
		sidra_fail 7 "$sidra_engine compose stop failed in $opt_dir."
	fi
	while read -r sidra_volume; do
		[ -n "$sidra_volume" ] || continue
		sidra_full="${sidra_project}_${sidra_volume}"
		sidra_say "Copying $sidra_full."
		if ! $sidra_engine run --rm -v "$sidra_full:/data:ro" -v "$sidra_record:/backup" "$SIDRA_HELPER_IMAGE" tar "$sidra_tar_flags" "/backup/$sidra_volume.$sidra_tar_ext" -C /data .; then
			sidra_start_stopped || true
			sidra_fail 7 "Copying $sidra_full failed. The stack is started again on the images it was running."
		fi
	done < "$sidra_scratch/copy-volumes"
	sidra_say 'Starting the stack again before the upgrade continues.'
	if ! sidra_start_stopped; then
		sidra_fail 7 "$sidra_engine start failed in $opt_dir after the copy. Read $sidra_engine compose logs there."
	fi
}

sidra_backup() {
	if [ "$opt_skip_backup" -eq 1 ]; then
		sidra_say 'Skipping the backup. --skip-backup-accept-data-loss was given, so a schema change has no way back.'
		return 0
	fi
	sidra_dump_postgres
	if [ "$opt_no_volume_backup" -eq 1 ]; then
		sidra_say 'Skipping the uploads copy. --no-volume-backup was given.'
		return 0
	fi
	sidra_copy_volumes
}

sidra_postgres_major() {
	sidra_pg_image=$(sed -n 's/^[[:space:]]*image:[[:space:]]*\(postgres:[^[:space:]]*\).*/\1/p' "$1" | head -n 1)
	if [ -z "$sidra_pg_image" ]; then
		sidra_pg_image=$(sed -n 's/^[[:space:]]*image:[[:space:]]*${SIDRA_POSTGRES_IMAGE:-\([^}]*\)}.*/\1/p' "$1" | head -n 1)
		if [ -n "$sidra_pg_image" ] && [ -n "$(sidra_compose_value SIDRA_POSTGRES_IMAGE)" ]; then
			sidra_pg_image=$(sidra_compose_value SIDRA_POSTGRES_IMAGE)
		fi
	fi
	sidra_pg_image=${sidra_pg_image%%@*}
	case ${sidra_pg_image##*/} in
		*:*) printf '%s\n' "${sidra_pg_image##*:}" | sed -n 's/^\([0-9][0-9]*\).*/\1/p' ;;
	esac
}

# A newer Postgres major does not read the data directory an older major wrote,
# so moving between majors means dumping, removing the volume that holds the
# database, and restoring into an empty directory. Removing that volume is the
# one destructive act in the whole procedure, and it is not something a script
# should do on an operator's behalf while they read scrolling output.
#
# The refreshed file is still in the scratch directory when this runs, so a
# refusal here leaves the instance exactly as it was.
sidra_guard_postgres_major() {
	sidra_old_major=$(sidra_postgres_major "$opt_dir/$sidra_compose_base")
	sidra_new_major=$(sidra_postgres_major "$sidra_scratch/docker-compose.yml.part")
	if [ -z "$sidra_old_major" ] || [ -z "$sidra_new_major" ]; then
		return 0
	fi
	if [ "$sidra_old_major" = "$sidra_new_major" ]; then
		return 0
	fi
	sidra_fail 3 "The refreshed docker-compose.yml pins postgres:$sidra_new_major and this instance runs postgres:$sidra_old_major. A major version change goes through a dump, an empty data directory and a restore, which this script does not do because it destroys the volume holding the database. Nothing was changed. The procedure is at https://onsidra.com/operator/upgrading/"
}

# Which mounted files the refresh changes, and therefore which services need a
# restart rather than a recreate. The comparison happens while the new copies are
# still in the scratch directory, because once they are in place the old bytes
# are gone.
sidra_note_mounted_changes() {
	: > "$sidra_scratch/restart"
	sidra_mounted_files > "$sidra_scratch/mounts"
	while read -r sidra_file sidra_service; do
		[ -n "$sidra_file" ] || continue
		if [ ! -e "$opt_dir/$sidra_file" ]; then
			continue
		fi
		if ! cmp -s "$opt_dir/$sidra_file" "$sidra_scratch/$sidra_file.part"; then
			printf '%s %s\n' "$sidra_file" "$sidra_service" >> "$sidra_scratch/restart"
		fi
	done < "$sidra_scratch/mounts"
}

# The service names the docker-compose.yml in place defines, one per line.
#
# A rollback puts back the stack files the record holds, and a record taken
# before a service was renamed names the old service. Restarting a service the
# file in place does not define fails, so the name is checked first.
#
# By hand:
#   docker compose config --services
sidra_compose_services() {
	sidra_compose_query --services || return 1
	sort -u "$sidra_scratch/compose-out"
}

sidra_restart_mounted() {
	[ -s "$sidra_scratch/restart" ] || return 0
	if ! sidra_compose_services > "$sidra_scratch/services"; then
		sidra_fail 6 "$sidra_engine compose config --services failed in $opt_dir, so the services that mount a refreshed file cannot be restarted. Compose printed:
$(sidra_compose_error '  ')"
	fi
	while read -r sidra_file sidra_service; do
		[ -n "$sidra_service" ] || continue
		if ! grep -qxF "$sidra_service" "$sidra_scratch/services"; then
			sidra_say "Skipping the restart of $sidra_service, because the $sidra_compose_base in $opt_dir defines no service by that name."
			continue
		fi
		sidra_say "Restarting $sidra_service, because $sidra_file is mounted into it and up -d does not reload a mounted file."
		if ! $sidra_engine compose restart "$sidra_service"; then
			sidra_fail 6 "$sidra_engine compose restart $sidra_service failed in $opt_dir."
		fi
	done < "$sidra_scratch/restart"
}

# A record is created before the upgrade touches anything, so a run that refuses
# or fails after this point still leaves one behind. Such a record describes the
# state the instance is already in, which makes a rollback to it a no-op rather
# than a mistake. Only the newest record is ever used.
sidra_prepare_record() {
	mkdir -p "$opt_backup_dir"
	chmod 700 "$opt_backup_dir"
	sidra_record="$opt_backup_dir/$SIDRA_RECORD_PREFIX$(date -u +%Y%m%dT%H%M%SZ)"
	if [ -e "$sidra_record" ]; then
		sidra_fail 3 "$sidra_record exists already."
	fi
	mkdir -m 700 "$sidra_record"
}

# Record names include a UTC stamp, so the shell expands the glob in byte order
# and the last match is the most recent upgrade.
sidra_newest_record() {
	sidra_newest=''
	for sidra_candidate in "$opt_backup_dir/$SIDRA_RECORD_PREFIX"*; do
		[ -d "$sidra_candidate" ] || continue
		sidra_newest=${sidra_candidate##*/}
	done
	printf '%s' "$sidra_newest"
}

sidra_verify_stack() {
	sidra_say 'Waiting for every service to report ready.'
	if ! sidra_wait_ready; then
		sidra_fail 6 "The stack is not ready after $SIDRA_READY_TIMEOUT seconds. $(sidra_not_ready_detail)
Read $sidra_engine compose logs in $opt_dir."
	fi
	sidra_origin_value=$(sidra_public_origin)
	if [ -n "$sidra_origin_value" ]; then
		sidra_probe "$sidra_origin_value"
	fi
}

# A plan writes nothing itself. The run it describes writes .env before it reads
# anything when a required key is absent, and saying otherwise would describe a
# different run.
sidra_plan_footer() {
	if [ -s "$sidra_scratch/plan-secrets" ]; then
		sidra_say 'This plan wrote nothing. The run it describes writes the keys above into .env before anything else.'
	else
		sidra_say 'Nothing outside a temporary directory was written.'
	fi
}

sidra_plan_update() {
	sidra_say 'Plan: upgrade'
	sidra_say "  directory     $opt_dir"
	sidra_say "  ref           $opt_ref"
	sidra_say "  image tag     $(sidra_env_value SIDRA_IMAGE_TAG) from .env"
	sidra_say "  backup dir    $opt_backup_dir"
	sidra_missing_required_secrets > "$sidra_scratch/plan-secrets"
	if [ -s "$sidra_scratch/plan-secrets" ]; then
		sidra_say '  writes .env   the run mints these before it reads anything, because the refreshed stack requires them'
		while read -r sidra_key; do
			[ -n "$sidra_key" ] || continue
			sidra_say "                $sidra_key"
		done < "$sidra_scratch/plan-secrets"
	fi
	sidra_running_image_ids > "$sidra_scratch/running"
	if ! sidra_compose_images > "$sidra_scratch/refs"; then
		sidra_say '  refusal       $sidra_engine compose config --images fails here, and step 1 of the upgrade reads that list'
		sidra_say '  compose said'
		sidra_compose_error '    '
		if [ -s "$sidra_scratch/plan-secrets" ]; then
			sidra_say '  outcome       the run writes the keys above first, which may be what Compose is missing, so this refusal may not stand'
		else
			sidra_say '  outcome       the run stops on step 1 and changes nothing'
		fi
		sidra_plan_footer
		return 0
	fi
	sidra_say '  running now'
	while read -r sidra_ref; do
		[ -n "$sidra_ref" ] || continue
		sidra_id=$(sidra_recorded_id_for "$sidra_ref")
		if [ -z "$sidra_id" ]; then
			sidra_id='no container runs this image'
		fi
		sidra_say "    $sidra_ref $sidra_id"
	done < "$sidra_scratch/refs"
	if [ "$opt_skip_backup" -eq 1 ]; then
		sidra_say '  backup        none, and a schema change would have no way back'
	elif [ "$opt_no_volume_backup" -eq 1 ]; then
		sidra_say '  backup        the database dump, .env, and the stack files'
	else
		if [ "$opt_no_volume_compression" -eq 1 ]; then
			sidra_say '  backup        the database dump, the uploads volume uncompressed, .env, and the stack files'
		else
			sidra_say '  backup        the database dump, the uploads volume, .env, and the stack files'
		fi
		sidra_say '  downtime      the stack stops for the uploads copy, then again for the recreate'
	fi
	sidra_fetch_stack
	sidra_say '  file changes'
	sidra_changed=0
	while read -r sidra_file; do
		[ -n "$sidra_file" ] || continue
		sidra_placed=$(sidra_placed_name "$sidra_file")
		if [ ! -e "$opt_dir/$sidra_placed" ]; then
			sidra_say "    $sidra_placed is new"
			sidra_changed=1
		elif cmp -s "$opt_dir/$sidra_placed" "$sidra_scratch/$sidra_file.part"; then
			sidra_say "    $sidra_placed is unchanged"
		else
			sidra_say "    $sidra_placed changes"
			sidra_changed=1
		fi
	done < "$sidra_scratch/files"
	if [ "$sidra_changed" -eq 0 ]; then
		sidra_say "  note          ref $opt_ref moves no stack file"
	fi
	sidra_old_major=$(sidra_postgres_major "$opt_dir/$sidra_compose_base")
	sidra_new_major=$(sidra_postgres_major "$sidra_scratch/docker-compose.yml.part")
	if [ -n "$sidra_old_major" ] && [ -n "$sidra_new_major" ] && [ "$sidra_old_major" != "$sidra_new_major" ]; then
		sidra_say "  refusal       postgres moves from $sidra_old_major to $sidra_new_major, which this script does not do"
		sidra_say '  outcome       the run stops at that refusal and changes nothing'
		sidra_plan_footer
		return 0
	fi
	sidra_note_mounted_changes
	if [ -s "$sidra_scratch/restart" ]; then
		while read -r sidra_file sidra_service; do
			[ -n "$sidra_service" ] || continue
			sidra_say "  restart       $sidra_service, because $sidra_file changes and a mounted file survives up -d"
		done < "$sidra_scratch/restart"
	fi
	sidra_say '  commands      $sidra_engine compose pull, $sidra_engine compose up -d'
	sidra_plan_footer
	sidra_say 'Drop --dry-run to run this.'
}

sidra_plan_rollback() {
	sidra_rollback_name=$(sidra_newest_record)
	if [ -z "$sidra_rollback_name" ]; then
		sidra_fail 2 "No record in $opt_backup_dir. A rollback needs an upgrade that recorded what was running."
	fi
	sidra_rollback_dir="$opt_backup_dir/$sidra_rollback_name"
	sidra_recorded_tag=$(head -n 1 "$sidra_rollback_dir/$SIDRA_TAG_FILE" 2>/dev/null || true)
	sidra_current_tag=$(sidra_env_value SIDRA_IMAGE_TAG)
	sidra_say 'Plan: rollback'
	sidra_say "  directory     $opt_dir"
	sidra_say "  record        $sidra_rollback_dir"
	if [ "$sidra_recorded_tag" = "$sidra_current_tag" ]; then
		sidra_say "  image tag     stays $sidra_current_tag, so the recorded image IDs move back onto it"
	else
		sidra_say "  image tag     $sidra_current_tag becomes $sidra_recorded_tag in .env"
	fi
	sidra_say '  images'
	while read -r sidra_ref sidra_id; do
		[ -n "$sidra_ref" ] || continue
		if [ "$sidra_id" = '-' ]; then
			sidra_say "    $sidra_ref was not recorded with an ID"
		elif $sidra_engine image inspect --format '{{.Id}}' "$sidra_id" >/dev/null 2>&1; then
			sidra_say "    $sidra_ref back to $sidra_id"
		else
			sidra_say "    $sidra_ref is gone from this host, so $sidra_id cannot come back"
		fi
	done < "$sidra_rollback_dir/$SIDRA_IMAGES_FILE"
	sidra_say "  files         restored from $sidra_rollback_dir"
	sidra_say '  database      stays where the new release left it'
	sidra_say 'Nothing is written. Drop --dry-run to run this.'
}

# The full upgrade, in the order that leaves a working instance behind at every
# point it can fail.
sidra_run_update() {
	sidra_open_scratch "$opt_dir"
	sidra_stack_files > "$sidra_scratch/files"
	sidra_fill_required_secrets
	sidra_record_state
	sidra_save_current_files
	sidra_backup
	sidra_fetch_stack
	sidra_guard_postgres_major
	sidra_note_mounted_changes
	sidra_place_stack
	# The pull runs while the old containers still serve, so the long part of an
	# upgrade costs no downtime.
	#
	# By hand:
	#   docker compose pull
	sidra_say 'Pulling images.'
	if ! $sidra_engine compose pull; then
		sidra_fail 4 "$sidra_engine compose pull failed in $opt_dir. The stack files are refreshed and the instance still runs the old images."
	fi
	# Recreates the containers whose image or configuration changed and leaves
	# the rest running.
	#
	# By hand:
	#   docker compose up -d --remove-orphans
	#
	# Behind your own reverse proxy every command names the overlay, which
	# COMPOSE_FILE in .env does once. An invocation without it recreates the edge
	# from the base file, which binds 80 and 443 and requests its own
	# certificate.
	#
	# api, worker, users-shard and messages-shard each apply the database schema
	# while they start, so the upgrade is not finished until all four are back
	# up. All four take the same Postgres advisory lock around that work, so
	# several of them starting at once is safe.
	#
	# app-proxy waits for api to report healthy and the edge waits for the
	# Gateway, so the hostname returns errors for a minute or two after this
	# call. The api healthcheck allows 90 seconds before it counts a failure.
	sidra_say 'Recreating the stack.'
	if ! $sidra_engine compose up -d --remove-orphans; then
		sidra_fail 6 "$sidra_engine compose up -d failed in $opt_dir. Read $sidra_engine compose logs there."
	fi
	sidra_restart_mounted
	sidra_verify_stack
	sidra_say "Instance upgraded in $opt_dir."
	sidra_say "The record of what it ran before is in $sidra_record."
	sidra_say "Go back with sh install.sh --rollback --dir $opt_dir."
	exit 0
}

# Puts one line of .env back, and proves it touched nothing else.
#
# SIDRA_IMAGE_TAG is the only key this function writes. Every other line,
# which is every secret, is compared byte for byte before the new file replaces
# the old one, so a rewrite that lost or changed a secret cannot land.
sidra_set_image_tag() {
	if ! grep -q '^SIDRA_IMAGE_TAG=' "$opt_dir/.env"; then
		sidra_fail 3 "$opt_dir/.env declares no SIDRA_IMAGE_TAG, so the tag cannot be put back. Set it by hand."
	fi
	sidra_old_umask=$(umask)
	umask 077
	sed "s|^SIDRA_IMAGE_TAG=.*|SIDRA_IMAGE_TAG=$1|" "$opt_dir/.env" > "$sidra_scratch/env.new"
	grep -v '^SIDRA_IMAGE_TAG=' "$opt_dir/.env" > "$sidra_scratch/env.before" || true
	grep -v '^SIDRA_IMAGE_TAG=' "$sidra_scratch/env.new" > "$sidra_scratch/env.after" || true
	if [ ! -s "$sidra_scratch/env.before" ] || ! cmp -s "$sidra_scratch/env.before" "$sidra_scratch/env.after"; then
		umask "$sidra_old_umask"
		sidra_fail 3 'Rewriting SIDRA_IMAGE_TAG would have changed another line in .env. Nothing was written.'
	fi
	mv "$sidra_scratch/env.new" "$opt_dir/.env"
	chmod 600 "$opt_dir/.env"
	umask "$sidra_old_umask"
	sidra_say "SIDRA_IMAGE_TAG in .env is $1."
}

# A rollback moves the images and the stack files back. The database stays where
# the new release left it, because api, worker, users-shard and messages-shard
# apply schema work in place while they start and an older image does not undo
# it. Across a release that changed the schema, the dump in the record is the
# only way back, and putting it back is a separate decision an operator makes.
#
# Two shapes, depending on what the upgrade moved:
#
#   A pinned tag moved, so the old images still have their own tag. The tag goes
#   back into .env and Compose finds them.
#
#     By hand: set SIDRA_IMAGE_TAG back, then docker compose up -d
#
#   A moving tag such as v1 stayed put and the images under it changed. The
#   recorded image IDs are still on the host until a prune removes them, so the
#   old ID goes back onto the tag it had.
#
#     By hand: docker image tag <recorded id> ghcr.io/onsidra/sidra-api:v1
#
# Neither shape pulls. A pull is what moved the instance forward in the first
# place, and running one here would undo the rollback in the same breath.
sidra_run_rollback() {
	sidra_rollback_name=$(sidra_newest_record)
	if [ -z "$sidra_rollback_name" ]; then
		sidra_fail 2 "No record in $opt_backup_dir. A rollback needs an upgrade that recorded what was running."
	fi
	sidra_rollback_dir="$opt_backup_dir/$sidra_rollback_name"
	if [ ! -s "$sidra_rollback_dir/$SIDRA_IMAGES_FILE" ]; then
		sidra_fail 2 "$sidra_rollback_dir records no images."
	fi
	sidra_open_scratch "$opt_dir"
	sidra_stack_files > "$sidra_scratch/files"
	sidra_say "Rolling back to $sidra_rollback_dir."

	sidra_recorded_tag=$(head -n 1 "$sidra_rollback_dir/$SIDRA_TAG_FILE" 2>/dev/null || true)
	sidra_current_tag=$(sidra_env_value SIDRA_IMAGE_TAG)
	sidra_moved=0
	if [ -n "$sidra_recorded_tag" ] && [ "$sidra_recorded_tag" != "$sidra_current_tag" ]; then
		case $sidra_recorded_tag in
			''|*' '*|*/*) sidra_fail 3 "The recorded image tag $sidra_recorded_tag is not an image tag." ;;
		esac
		sidra_set_image_tag "$sidra_recorded_tag"
		sidra_moved=1
	else
		while read -r sidra_ref sidra_id; do
			[ -n "$sidra_ref" ] || continue
			[ "$sidra_id" != '-' ] || continue
			if ! $sidra_engine image inspect --format '{{.Id}}' "$sidra_id" >/dev/null 2>&1; then
				sidra_say "$sidra_ref is gone from this host, so it keeps the image it has now."
				continue
			fi
			if ! $sidra_engine image tag "$sidra_id" "$sidra_ref"; then
				sidra_fail 3 "Cannot put $sidra_id back on $sidra_ref."
			fi
			sidra_moved=1
		done < "$sidra_rollback_dir/$SIDRA_IMAGES_FILE"
	fi
	if [ "$sidra_moved" -eq 0 ]; then
		sidra_fail 2 "Nothing in $sidra_rollback_dir can be put back. The recorded tag is the one in .env and every recorded image has been removed from this host, which a $sidra_engine image prune does."
	fi

	while read -r sidra_file; do
		[ -n "$sidra_file" ] || continue
		if [ -s "$sidra_rollback_dir/$sidra_file" ]; then
			cp -p "$sidra_rollback_dir/$sidra_file" "$opt_dir/$(sidra_placed_name "$sidra_file")"
		elif [ -e "$sidra_rollback_dir/$sidra_file" ]; then
			sidra_fail 3 "$sidra_rollback_dir/$sidra_file is empty, so restoring it would replace a working file with nothing. Nothing was restored. Take the file from another record or from the ref the record names."
		fi
	done < "$sidra_scratch/files"
	sidra_say "Stack files in $opt_dir are the ones the record holds."

	sidra_say 'Recreating the stack.'
	if ! $sidra_engine compose up -d --remove-orphans; then
		sidra_fail 6 "$sidra_engine compose up -d failed in $opt_dir. Read $sidra_engine compose logs there."
	fi
	# The mounted file came back from the record, so its service restarts.
	# Comparing it first would save one restart and cost the reader a reason.
	sidra_mounted_files > "$sidra_scratch/restart"
	sidra_restart_mounted
	sidra_verify_stack
	sidra_say "Instance rolled back in $opt_dir."
	if [ -s "$sidra_rollback_dir/$SIDRA_DUMP_FILE" ]; then
		sidra_say "The database did not move. Restore it from $sidra_rollback_dir/$SIDRA_DUMP_FILE only when the release you left changed the schema."
	else
		sidra_say "The database did not move. That record holds no dump, because the upgrade ran with --skip-backup-accept-data-loss, so a release that changed the schema has no way back."
	fi
	exit 0
}

# Podman writes a health_status event to the journal for every healthcheck run,
# with every label of the container in it, and this stack runs two dozen checks
# every ten seconds. Compose and this script read health from inspect, so the
# events have no reader here. An operator who set the key either way keeps it.
sidra_quiet_podman_health_events() {
	[ "$sidra_engine_kind" = 'podman' ] || return 0
	[ "$opt_dry_run" -eq 0 ] || return 0
	if [ "$(id -u)" -eq 0 ]; then
		sidra_conf_dir=/etc/containers/containers.conf.d
	else
		sidra_conf_dir=${XDG_CONFIG_HOME:-$HOME/.config}/containers/containers.conf.d
	fi
	if grep -qs '^[[:space:]]*healthcheck_events[[:space:]]*=' /usr/share/containers/containers.conf /etc/containers/containers.conf /etc/containers/containers.conf.d/*.conf "${XDG_CONFIG_HOME:-$HOME/.config}/containers/containers.conf" "${XDG_CONFIG_HOME:-$HOME/.config}/containers/containers.conf.d/"*.conf; then
		return 0
	fi
	mkdir -p "$sidra_conf_dir" && printf '[engine]\nhealthcheck_events = false\n' > "$sidra_conf_dir/sidra-healthcheck-events.conf" || return 0
	sidra_say "Wrote $sidra_conf_dir/sidra-healthcheck-events.conf, which stops Podman from logging every healthcheck run to the journal. Health checks still run."
}

sidra_preflight
sidra_validate_options
sidra_resolve_values
sidra_quiet_podman_health_events

if [ "$opt_update" -eq 1 ]; then
	sidra_refresh_installer
fi

if [ "$opt_update" -eq 1 ] || [ "$opt_rollback" -eq 1 ]; then
	sidra_require_instance
	sidra_resolve_ref
	sidra_require_compose_files
	cd "$opt_dir"
	sidra_set_project
	if [ "$opt_dry_run" -eq 1 ]; then
		# The dry run downloads into a temporary directory so it can name the
		# files that actually change, the services that actually restart, and a
		# Postgres major that would stop the run. It removes that directory on
		# exit and touches nothing in the working directory.
		sidra_open_scratch "${TMPDIR:-/tmp}"
		sidra_stack_files > "$sidra_scratch/files"
		if [ "$opt_rollback" -eq 1 ]; then
			sidra_plan_rollback
		else
			sidra_plan_update
		fi
		exit 0
	fi
	if [ "$opt_rollback" -eq 1 ]; then
		sidra_run_rollback
	fi
	sidra_run_update
fi

sidra_resolve_ref

if [ "$opt_dry_run" -eq 1 ]; then
	sidra_print_plan
	exit 0
fi

mkdir -p "$opt_dir"
cd "$opt_dir"

if [ -e "$opt_dir/.env" ]; then
	sidra_fail 3 "$opt_dir/.env exists. Run with --update to upgrade the instance and keep the secrets."
fi

sidra_open_scratch "$opt_dir"
sidra_fetch_stack
sidra_place_stack
sidra_check_volumes

sidra_say 'Generating secrets.'
if ! sidra_generate_vapid; then
	sidra_fail 5 "Could not generate a VAPID key of the required shape in $SIDRA_VAPID_ATTEMPTS attempts."
fi
sidra_write_env
sidra_say "Wrote $opt_dir/.env, readable by you alone."
sidra_say 'That .env serves https on 443, which is the only layout this script writes. The .env.example beside it says what to change for any other one.'

if [ "$opt_no_start" -eq 1 ]; then
	sidra_say "Start the instance with $sidra_engine compose up -d in $opt_dir."
	sidra_say_first_run
	sidra_say "Secrets are in $opt_dir/.env. Back that file up."
	exit 0
fi

sidra_say 'Pulling images. The first start pulls eighteen of them, which takes several minutes.'
if ! $sidra_engine compose pull; then
	sidra_fail 4 "$sidra_engine compose pull failed in $opt_dir. Nothing was started."
fi
sidra_say 'Starting the stack.'
if ! $sidra_engine compose up -d; then
	sidra_fail 6 "$sidra_engine compose up -d failed in $opt_dir. Read $sidra_engine compose logs there."
fi
sidra_say 'Waiting for every service to report ready.'
if ! sidra_wait_ready; then
	sidra_fail 6 "The stack is not ready after $SIDRA_READY_TIMEOUT seconds. $(sidra_not_ready_detail)
Read $sidra_engine compose logs in $opt_dir."
fi
sidra_ready_origin=$(sidra_public_origin)
if [ -z "$sidra_ready_origin" ]; then
	sidra_ready_origin="https://$opt_domain"
fi
sidra_probe "$sidra_ready_origin"

sidra_say "Instance ready at $sidra_ready_origin"
sidra_say_first_run
sidra_say "Secrets are in $opt_dir/.env. Back that file up."
