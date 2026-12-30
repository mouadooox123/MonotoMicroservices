FROM public.ecr.aws/docker/library/node:22-alpine AS build
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY frontend/ ./
COPY samples/ /app/samples/
RUN npm run demo && npm run build

FROM public.ecr.aws/docker/library/caddy:2-alpine
COPY frontend/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/frontend/dist /srv
