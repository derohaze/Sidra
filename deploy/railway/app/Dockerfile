# Sidra web app: builds our fork of sidra_app and serves it with the upstream app-proxy binary.
FROM node:26-trixie-slim AS app-build
WORKDIR /usr/src/app
RUN npm install -g pnpm@11.27.0
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates build-essential clang \
	&& rm -rf /var/lib/apt/lists/*
ENV RUSTUP_HOME=/usr/local/rustup CARGO_HOME=/usr/local/cargo PATH=/usr/local/cargo/bin:$PATH
RUN curl --retry 3 --retry-all-errors --proto '=https' --tlsv1.2 -fsSL https://sh.rustup.rs \
	| sh -s -- -y --no-modify-path --profile minimal --default-toolchain 1.98.1 --target wasm32-unknown-unknown

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches/ ./patches/
COPY apps/web/package.json ./apps/web/
COPY packages/constants/package.json ./packages/constants/
COPY packages/date_utils/package.json ./packages/date_utils/
COPY packages/geo_utils/package.json ./packages/geo_utils/
COPY packages/instance_bootstrap/package.json ./packages/instance_bootstrap/
COPY packages/limits/package.json ./packages/limits/
COPY packages/schema/package.json ./packages/schema/
COPY packages/snowflake/package.json ./packages/snowflake/
COPY packages/voice_engine_v2/package.json ./packages/voice_engine_v2/
COPY apps/web/pkgs/list_utils/package.json ./apps/web/pkgs/list_utils/
COPY apps/web/pkgs/number_utils/package.json ./apps/web/pkgs/number_utils/
COPY apps/web/pkgs/livekit-client/package.json ./apps/web/pkgs/livekit-client/
RUN pnpm install --frozen-lockfile --filter sidra_app...

COPY tsconfigs ./tsconfigs
COPY packages/constants/ ./packages/constants/
COPY packages/date_utils/ ./packages/date_utils/
COPY packages/geo_utils/ ./packages/geo_utils/
COPY packages/instance_bootstrap/ ./packages/instance_bootstrap/
COPY packages/limits/ ./packages/limits/
COPY packages/schema/ ./packages/schema/
COPY packages/snowflake/ ./packages/snowflake/
COPY packages/voice_engine_v2/ ./packages/voice_engine_v2/
COPY packages/fonts/css/ ./packages/fonts/css/
COPY packages/fonts/files/ ./packages/fonts/files/
COPY packages/fonts/NOTICE.md packages/fonts/LICENSE-IBM-PLEX.txt ./packages/fonts/
COPY crates/markdown-parser/Cargo.toml ./crates/markdown-parser/
COPY crates/markdown-parser/.cargo/ ./crates/markdown-parser/.cargo/
COPY crates/markdown-parser/benches/parser.rs ./crates/markdown-parser/benches/
COPY crates/markdown-parser/src/ ./crates/markdown-parser/src/
COPY tools/ci/ ./tools/ci/
COPY apps/web/index.html apps/web/lingui.config.js apps/web/package.json apps/web/postcss.config.js apps/web/rspack.config.mjs apps/web/tsconfig.base.json apps/web/tsconfig.json ./apps/web/
COPY apps/web/pkgs/list_utils/ ./apps/web/pkgs/list_utils/
COPY apps/web/pkgs/number_utils/ ./apps/web/pkgs/number_utils/
COPY apps/web/pkgs/livekit-client/ ./apps/web/pkgs/livekit-client/
COPY apps/web/rust/ ./apps/web/rust/
COPY apps/web/scripts/ ./apps/web/scripts/
COPY apps/web/src/ ./apps/web/src/
ENV pnpm_config_verify_deps_before_run=false npm_config_verify_deps_before_run=false
RUN cd apps/web && NODE_OPTIONS=--max-old-space-size=8192 pnpm build && find dist -name '*.map' -delete

FROM ghcr.io/onsidra/sidra-app-proxy-self-hosted@sha256:440d1bb9100c11698ca85f6a300cf6df54ecdd795a8b18728a8630d67e424071
USER root
RUN rm -rf /srv/app/static
COPY --from=app-build /usr/src/app/apps/web/dist /srv/app/static
USER 65532:65532
ENV SIDRA_APP_PROXY_HOST="0.0.0.0"
