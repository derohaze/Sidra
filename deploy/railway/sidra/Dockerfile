# Sidra sidecars: sidra-svc (profile effects, badges, frames) on :3000 and the admin rebrand proxy on :3001.
FROM oven/bun:1-alpine
WORKDIR /app
COPY services/profile/service/ /app/
COPY services/profile/frames/ /frames/
COPY services/profile/effects/ /effects/
COPY packages/constants/src/ /packages/constants/src/
COPY config/branding.json /config/branding.json
ENV DATA_DIR=/data SIDRA_FRAME_ASSET_DIR=/frames SIDRA_EFFECT_ASSET_DIR=/effects HOST=::
CMD ["sh", "-c", "if [ -f /data/.restore.tgz ]; then tar xzf /data/.restore.tgz -C /data && rm /data/.restore.tgz; fi; PORT=3001 bun run /app/admin-proxy.ts & PORT=3000 exec bun run /app/server.ts"]
