FROM node:22-bookworm-slim AS build
WORKDIR /web
COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/package.json
COPY apps/api/package.json ./apps/api/package.json
RUN npm ci --workspace apps/web --include-workspace-root --no-audit --no-fund
COPY apps/web/ ./apps/web/
RUN npm --workspace apps/web run build
FROM nginx:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /web/apps/web/dist /usr/share/nginx/html
EXPOSE 80
