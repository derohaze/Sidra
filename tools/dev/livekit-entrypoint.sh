#!/usr/bin/env bash
set -euo pipefail

config_template="${1:?Usage: livekit-entrypoint.sh CONFIG [LIVEKIT_ARGS...]}"
shift

node_ip="$(ip -4 -o addr show dev eth0 scope global | awk 'NR == 1 {split($4, address, "/"); print address[1]; exit}')"
if [[ -z "$node_ip" ]]; then
	echo "Could not determine the WSL eth0 IPv4 address for LiveKit." >&2
	exit 1
fi

if ! grep -qE '^[[:space:]]*node_ip:' "$config_template"; then
	echo "LiveKit config is missing the node_ip setting: $config_template" >&2
	exit 1
fi

umask 077
runtime_config=/run/sidra-livekit.yaml
sed -E "s/^([[:space:]]*node_ip:[[:space:]]*).*/\1$node_ip/" "$config_template" >"$runtime_config"
echo "Starting LiveKit with WSL node IP $node_ip"
exec /usr/local/bin/livekit-server --config "$runtime_config" "$@"
