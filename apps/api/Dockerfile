FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
RUN npm ci --workspace apps/api --include-workspace-root --no-audit --no-fund
COPY apps/api ./apps/api
RUN npm run db:generate
EXPOSE 4000
CMD ["node", "apps/api/src/server.js"]
