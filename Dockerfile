# Production image of lenaqar.com. It compiles nothing: GitHub builds the site (.github/workflows/deploy-hostinger.yml)
# and sends this file with the finished package (app/); the VPS only copies the package onto this base.
# Env at RUN time: compose `env_file:` (server-only values such as X_API_KEY). None of it is in the package.
FROM node:20-bookworm-slim
WORKDIR /app
COPY --chown=node:node app/ ./
# Catalogue snapshots (src/lib/lenaqar/snapshot-store.js). Compose mounts the
# shared `lenaqar-cache` volume here; created owned by node so the empty
# volume inherits a writable directory.
RUN mkdir -p /app/.lenaqar-cache && chown node:node /app/.lenaqar-cache
ARG GIT_SHA=unknown
ARG BUILT_AT=unknown
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    NODE_OPTIONS=--max-old-space-size=512 \
    LENAQAR_CACHE_DIR=/app/.lenaqar-cache \
    GIT_SHA=$GIT_SHA \
    BUILT_AT=$BUILT_AT
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/version').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
