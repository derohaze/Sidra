#!/bin/sh

export TMPDIR="${XDG_RUNTIME_DIR}/app/${FLATPAK_ID}"
export SIDRA_FLATPAK_COMMAND="${FLATPAK_ID}"

exec zypak-wrapper "/app/sidra/sidra-canary" "$@"
