# ConstructIQ

Build smarter. Manage better.

ConstructIQ is a multi-tenant construction operations workspace for Indian contractors. It includes project workspaces, attendance and wages, stock movements and transfers, procurement, expenses, invoices, payments, reporting and optional AI-assisted analytics.

## Repository layout

- `apps/web` - React, Vite and Tailwind interface
- `apps/api` - Express, Prisma, authorization, business workflows and workers
- `services/analytics` - internal FastAPI calculations, forecasts and document generation
- `apps/api/prisma` - authoritative schema and versioned migrations
- `docs` - API, accounting and operations guidance
- `e2e` - browser smoke tests

PostgreSQL owns business records. Redis supports BullMQ jobs. Analytics receives authorized snapshots from the API and has no database credentials. Gemini is optional. Core workflows work without an API key.

## Local setup on Windows

Install Node.js 22, Docker Desktop with Compose, and Python 3.11 or newer for Python tests. Run commands from the repository root in PowerShell. Allow sufficient free disk space for images and dependencies.

1. If no local `.env` exists, copy the template and replace the example secrets with independent random values.

   ```powershell
   Copy-Item .env.example .env
   npm ci
   npm run db:generate
   ```

2. Start local infrastructure.

   ```powershell
   docker compose up -d postgres redis analytics
   ```

3. For a **new, empty** local database, apply the checked-in migrations. Optionally add the fictional demo organization.

   ```powershell
   npm run db:migrate:deploy
   npm run db:seed
   npm run dev
   ```

4. Open http://localhost:5173. The API health endpoint is http://localhost:4000/health and analytics health is http://localhost:8001/health.

The demo login is `owner@demo.constructiq.local` with password `Demo-ConstructIQ-2026!`. Use registration for a separate business. Demo credentials are for local use only.

The development database is published on port 5433. The application connects to it through the `DATABASE_URL` in `.env`. The worker connects to Redis at `REDIS_URL`.

### Existing local database

If an earlier version used `db:push`, its schema may exist without migration history. Back it up first. Do not reset or run schema-push commands against business data. Review the baseline and current schema with a database administrator before baselining migration history. The initial migration may be marked applied only when its complete schema has been verified. See [Operations](docs/OPERATIONS.md).

### Local Compose application

For a fresh local database, the same services can run in containers.

```powershell
docker compose up -d postgres redis analytics
docker compose run --rm api npm run db:migrate:deploy
docker compose run --rm api npm run db:seed
docker compose up -d --build api web worker
```

The web interface is at http://localhost:5173. These commands start local development services. They are not required to upload the source to GitHub.

## Verification

```powershell
npm test
npm run test:migrations
npm run test:integration
npm run build
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r services/analytics/requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest services/analytics -q
npx playwright install chrome
npm run test:e2e
```

The migration and API integration tests use isolated in-memory PostgreSQL. They do not use or modify the configured business database. Browser smoke tests use mocked API responses and a temporary Vite server. Chrome is required for the configured Playwright projects. See [Project status](PROJECT_STATUS.md) for coverage and limitations.

## Repository handoff

Commit source, migrations, lockfile, templates and documentation. Keep `.env`, `.env.production`, `.venv`, `node_modules`, build output and local test artifacts out of Git. Check the staged file list before pushing. No GitHub upload or deployment is required by this project.

See [Operations](docs/OPERATIONS.md) for production configuration, backups and restore guidance, and [Accounting](docs/ACCOUNTING.md) for calculation assumptions. Production configuration is provided for a future, independently reviewed rollout.
