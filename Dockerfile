# Chip Chums game server.
#
# Stage 1 bundles the TypeScript server (and its shared code) into one file.
# Stage 2 is just Node plus that file: no node_modules, no build tools.
# Accounts are saved in SQLite under /data, so mount a volume there.

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
COPY packages/desktop/package.json packages/desktop/
# --ignore-scripts skips Electron's binary download (the server doesn't need it).
RUN npm ci --ignore-scripts
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/server packages/server
RUN npm run bundle -w @chip-chums/server

FROM node:22-slim
ENV NODE_ENV=production \
    PORT=8080 \
    DB_PATH=/data/chip-chums.db
WORKDIR /app
COPY --from=build /app/packages/server/dist/server.mjs ./server.mjs
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8080
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server.mjs"]
