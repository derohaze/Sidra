# SPDX-License-Identifier: AGPL-3.0-or-later
FROM erlang:28-slim AS build

ARG RUST_TOOLCHAIN=1.98.1

ENV PATH="/root/.cargo/bin:${PATH}"

WORKDIR /usr/src/app

RUN apt-get update && apt-get install -y --no-install-recommends \
	git \
	curl \
	make \
	gcc \
	g++ \
	libc6-dev \
	ca-certificates \
	&& rm -rf /var/lib/apt/lists/*

RUN curl --retry 5 --retry-delay 2 --retry-all-errors -fsSL https://github.com/erlang/rebar3/releases/download/3.27.0/rebar3 -o /usr/local/bin/rebar3 && \
	chmod +x /usr/local/bin/rebar3

RUN curl --retry 5 --retry-delay 2 --retry-all-errors --proto '=https' --tlsv1.2 -fsSL https://sh.rustup.rs | \
	sh -s -- -y --profile minimal --default-toolchain "${RUST_TOOLCHAIN}"

COPY . .
WORKDIR /usr/src/app/services/realtime-gateway
RUN rebar3 compile --deps_only

RUN cp config/sys.config.template config/sys.config && \
	rebar3 as prod release

FROM erlang:28-slim

ARG BUILD_VERSION=""
ARG SOURCE_SHA=""
ARG SOURCE_DATE=""

LABEL org.opencontainers.image.title="sidra-gateway"
LABEL org.opencontainers.image.description="Sidra realtime gateway"
LABEL org.opencontainers.image.licenses="AGPL-3.0-or-later"
LABEL org.opencontainers.image.vendor="Sidra"
LABEL org.opencontainers.image.url="https://onsidra.com"
LABEL org.opencontainers.image.documentation="https://docs.onsidra.com"
LABEL org.opencontainers.image.source="https://github.com/onsidra/sidra"
LABEL org.opencontainers.image.version="${BUILD_VERSION}"
LABEL org.opencontainers.image.revision="${SOURCE_SHA}"
LABEL org.opencontainers.image.created="${SOURCE_DATE}"
LABEL com.onsidra.sidra.build-version="${BUILD_VERSION}"

WORKDIR /opt/sidra_gateway

RUN apt-get update && apt-get install -y --no-install-recommends \
	ca-certificates \
	curl \
	libstdc++6 \
	&& rm -rf /var/lib/apt/lists/*

COPY --from=build --chown=65532:65532 /usr/src/app/services/realtime-gateway/_build/prod/rel/sidra_gateway .
COPY --chown=65532:65532 services/realtime-gateway/scripts/docker_entrypoint.sh /opt/sidra_gateway/bin/docker_entrypoint.sh
COPY --chown=65532:65532 services/realtime-gateway/scripts/sidra_gateway_release_wrapper.sh /opt/sidra_gateway/bin/sidra_gateway.wrapper

RUN mv /opt/sidra_gateway/bin/sidra_gateway /opt/sidra_gateway/bin/sidra_gateway.real && \
	mv /opt/sidra_gateway/bin/sidra_gateway.wrapper /opt/sidra_gateway/bin/sidra_gateway && \
	chmod +x /opt/sidra_gateway/bin/docker_entrypoint.sh /opt/sidra_gateway/bin/sidra_gateway && \
	groupadd -r -g 65532 sidra && \
	useradd -r -u 65532 -g 65532 -s /sbin/nologin -d /opt/sidra_gateway sidra && \
	chown 65532:65532 /opt/sidra_gateway

USER 65532:65532

ENV BUILD_VERSION="${BUILD_VERSION}"

EXPOSE 8080 8081 4369

ENTRYPOINT ["/opt/sidra_gateway/bin/docker_entrypoint.sh"]
