# syntax=docker/dockerfile:1
# Build from the repository root:  docker build -f server/Dockerfile .
# (the root holds the one package-lock.json that both workspaces share)

# ---- build: compile TypeScript ------------------------------------------------
FROM node:22-slim AS build
WORKDIR /app

# Manifests first, so the dependency layer is reused until a package file changes.
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --workspace server

COPY server server
RUN npm run build --workspace server

# ---- runtime: production dependencies and compiled code only ------------------
FROM node:22-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --workspace server --omit=dev && npm cache clean --force

COPY --from=build /app/server/dist server/dist
# The migration runner reads these .sql files at run time.
COPY server/migrations server/migrations

# Drop root: the image ships an unprivileged "node" user.
USER node
EXPOSE 3000
CMD ["node", "server/dist/server.js"]
