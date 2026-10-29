#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMMAND="${1:-}"
TASKS=(services sidra-service media push api gateway-single worker proxy app-proxy app admin admin-ui)
INFRA=(sidra-valkey sidra-nats sidra-meilisearch sidra-seaweedfs sidra-mailpit)
LOG_PID=""

usage() {
	cat <<'EOF'
Usage: pnpm dev:<command>
  setup          Install and configure native WSL dependencies
  frontend       Start shared services and the SIDRA web app
  admin          Start shared services and the React admin UI
  backend        Start backend services only
  full           Start frontend, admin, backend, and LiveKit
  status         Show service health, ports, and process usage
  stop           Stop SIDRA development processes
  infra-start    Start local infrastructure services
  infra-status   Show local infrastructure status
  infra-stop     Stop SIDRA processes and infrastructure
  infra-restart  Restart local infrastructure services
EOF
}

require_systemd() {
	[[ -d /run/systemd/system ]] || { printf 'WSL systemd is not running.\n' >&2; exit 1; }
}

require_setup() {
	[[ -x "$ROOT/target/debug/sidra-dev" ]] || { printf 'Run `pnpm dev:setup` first.\n' >&2; exit 1; }
}

wait_tcp() {
	local name="$1" port="$2" deadline=$((SECONDS + ${SIDRA_DEV_STARTUP_TIMEOUT:-600}))
	printf 'Waiting for %s on port %s ...\n' "$name" "$port"
	while ((SECONDS < deadline)); do
		if timeout 1 bash -c "</dev/tcp/127.0.0.1/$port" 2>/dev/null; then
			printf '%s is healthy.\n' "$name"
			return 0
		fi
		sleep 1
	done
	printf 'Timed out waiting for %s on port %s.\n' "$name" "$port" >&2
	case "$name" in
		PostgreSQL) journalctl --no-pager -n 60 -u postgresql.service >&2 || true ;;
		Valkey) journalctl --no-pager -n 60 -u sidra-valkey.service >&2 || true ;;
		SeaweedFS-S3) journalctl --no-pager -n 60 -u sidra-seaweedfs.service >&2 || true ;;
		LiveKit) journalctl --no-pager -n 60 -u sidra-livekit.service >&2 || true ;;
		Rust\ service) journalctl --no-pager -n 80 -u sidra-dev@services.service >&2 || true ;;
	esac
	return 1
}

wait_http() {
	local name="$1" url="$2" deadline=$((SECONDS + ${SIDRA_DEV_STARTUP_TIMEOUT:-600}))
	printf 'Waiting for %s ...\n' "$name"
	while ((SECONDS < deadline)); do
		if curl --connect-timeout 2 --max-time 4 -fsS "$url" -o /dev/null 2>/dev/null; then
			printf '%s is healthy.\n' "$name"
			return 0
		fi
		sleep 2
	done
	printf 'Timed out waiting for %s at %s. Recent SIDRA logs:\n' "$name" "$url" >&2
	local args=() task
	for task in "${TASKS[@]}"; do args+=("--unit=sidra-dev@$task.service"); done
	journalctl --no-pager -n 80 "${args[@]}" >&2 || true
	return 1
}

start_infra() {
	require_systemd
	systemctl start postgresql.service sidra-native-infra.target
	wait_tcp PostgreSQL 5432
	wait_tcp Valkey 16379
	wait_http NATS http://127.0.0.1:8222/healthz
	wait_http Meilisearch http://127.0.0.1:7700/health
	wait_tcp SeaweedFS-S3 8333
	wait_http Mailpit http://127.0.0.1:8025/devmail/
}

start_task() { systemctl start "sidra-dev@$1.service"; }

start_core() {
	start_infra
	start_task services
	for port in 8110 8111 8112 8113 8120 8121 8122 8123 8124 8125; do wait_tcp "Rust service" "$port"; done
	start_task sidra-service
	wait_http Profile-service http://127.0.0.1:3010/health
	start_task media
	start_task push
	start_task api
	wait_http API http://127.0.0.1:8080/_health
	start_task gateway-single
	wait_http Gateway http://127.0.0.1:8771/_health/ready
	start_task worker
	start_task proxy
}

stream_logs() {
	local profile="$1" task units=()
	case "$profile" in
		frontend) units=(services sidra-service media push api gateway-single worker proxy app-proxy app) ;;
		admin) units=(services sidra-service media push api gateway-single worker proxy admin admin-ui) ;;
		backend) units=(services sidra-service media push api gateway-single worker proxy) ;;
		full) units=(services sidra-service media push api gateway-single worker proxy app-proxy app admin admin-ui) ;;
	esac
	local args=(--unit=postgresql.service --unit=sidra-valkey.service --unit=sidra-nats.service --unit=sidra-meilisearch.service --unit=sidra-seaweedfs.service --unit=sidra-mailpit.service)
	if [[ "$profile" == frontend || "$profile" == full ]]; then args+=(--unit=sidra-livekit.service); fi
	for task in "${units[@]}"; do args+=("--unit=sidra-dev@$task.service"); done
	journalctl --no-pager -f -n 0 -o short-iso "${args[@]}" &
	LOG_PID=$!
	trap 'if [[ -n "$LOG_PID" ]]; then kill "$LOG_PID" 2>/dev/null || true; fi; printf "\nLog view detached; SIDRA processes stay running.\n"' INT TERM
}

stop_tasks() {
	require_systemd
	local units=() task
	for task in "${TASKS[@]}"; do units+=("sidra-dev@$task.service"); done
	systemctl stop "${units[@]}" 2>/dev/null || true
	printf 'SIDRA development processes stopped. Infrastructure remains running.\n'
}

check_url() {
	local label="$1" url="$2" code
	code="$(curl --connect-timeout 1 --max-time 2 -sS -o /dev/null -w '%{http_code}' "$url" 2>/dev/null || true)"
	if [[ "$code" =~ ^2[0-9][0-9]$ ]]; then printf '  %-20s ok (%s)\n' "$label" "$code"; else printf '  %-20s not ready (%s)\n' "$label" "${code:-unreachable}"; fi
}

show_status() {
	local services=(postgresql sidra-valkey sidra-nats sidra-meilisearch sidra-seaweedfs sidra-mailpit sidra-livekit) task
	for task in "${TASKS[@]}"; do services+=("sidra-dev@$task"); done
	for service in "${services[@]}"; do printf '%-30s %s\n' "$service" "$(systemctl is-active "$service.service" 2>/dev/null || true)"; done
	printf '\nHealth checks:\n'
	check_url API http://127.0.0.1:8080/_health
	check_url Gateway http://127.0.0.1:8771/_health/ready
	check_url SIDRA-web http://127.0.0.1:8088/
	check_url Admin-React http://127.0.0.1:3020/@vite/client
	check_url Admin-backend http://127.0.0.1:3021/_health
	check_url Profile-service http://127.0.0.1:3010/health
	printf '\nListening ports:\n'
	ss -ltnp 2>/dev/null | awk 'NR == 1 || /:(5432|16379|4222|8222|7700|8333|1025|8025|8080|8082|8088|8771|8773|7880|3020|3021|3010|3000)( |$)/'
	printf '\nSIDRA process usage:\n'
	ps -eo pid,ppid,%cpu,%mem,rss,etime,args --sort=-%cpu 2>/dev/null | awk 'NR == 1 || /sidra-dev|sidra_api|sidra-admin|sidra_app_proxy|meilisearch|nats-server|weed mini|valkey-server/' | sed -n '1,20p'
}

case "$COMMAND" in
	setup) exec bash "$ROOT/tools/dev/setup-wsl.sh" ;;
	frontend|admin|backend|full)
		require_setup
		stream_logs "$COMMAND"
		start_core
		if [[ "$COMMAND" == frontend || "$COMMAND" == full ]]; then
			systemctl start sidra-livekit.service
			wait_tcp LiveKit 7880
		fi
		case "$COMMAND" in
			frontend)
				start_task app-proxy; start_task app
				wait_http Rspack http://127.0.0.1:3000/assets/main.js
				wait_http SIDRA-web http://127.0.0.1:8088/
				printf '\nSIDRA web is ready: http://localhost:8088\n'
				;;
			admin)
				start_task admin; start_task admin-ui
				wait_http Admin-backend http://127.0.0.1:3021/_health
				wait_http Admin-React-HMR http://127.0.0.1:3020/@vite/client
				printf '\nReact admin is ready: http://localhost:3020\n'
				;;
			backend) printf '\nSIDRA backend is ready.\n' ;;
			full)
				start_task app-proxy; start_task app; start_task admin; start_task admin-ui
				wait_http SIDRA-web http://127.0.0.1:8088/
				wait_http Admin-React-HMR http://127.0.0.1:3020/@vite/client
				printf '\nSIDRA web and admin are ready: http://localhost:8088 and http://localhost:3020\n'
				;;
		esac
		printf 'Logs are streaming below. Use Ctrl+C to detach; processes keep running.\n\n'
		wait "$LOG_PID" || true
		;;
	status|infra-status) require_systemd; show_status ;;
	stop) stop_tasks ;;
	infra-start) require_setup; start_infra; printf 'SIDRA infrastructure is ready.\n' ;;
	infra-stop)
		stop_tasks
		systemctl stop sidra-native-infra.target sidra-livekit.service "${INFRA[@]/%/.service}" postgresql.service 2>/dev/null || true
		printf 'SIDRA infrastructure stopped. Persistent data remains in %s/.sidra/dev.\n' "$ROOT"
		;;
	infra-restart)
		stop_tasks
		systemctl stop sidra-native-infra.target "${INFRA[@]/%/.service}" postgresql.service 2>/dev/null || true
		start_infra
		printf 'SIDRA infrastructure restarted.\n'
		;;
	*) usage; exit 2 ;;
esac
