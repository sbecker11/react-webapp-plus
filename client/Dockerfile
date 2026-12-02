# syntax=docker/dockerfile:1
# Build from the repository root:  docker build -f client/Dockerfile .

# ---- build: type-check and bundle the React app -------------------------------
FROM node:22-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --workspace client

COPY client client
RUN npm run build --workspace client

# ---- runtime: static files behind nginx, no Node ------------------------------
# The "unprivileged" image runs nginx as a non-root user and listens on 8080.
FROM nginxinc/nginx-unprivileged:alpine AS runtime
COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/client/dist /usr/share/nginx/html
EXPOSE 8080
