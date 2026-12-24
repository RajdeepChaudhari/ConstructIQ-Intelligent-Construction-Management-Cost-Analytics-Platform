# ConstructIQ — Agent Guide

## Product and stack
Multi-tenant construction operations for Indian SMB contractors. JavaScript ES modules, React + Vite + Tailwind, Express, Prisma/PostgreSQL, FastAPI analytics boundary, Redis/BullMQ, Socket.IO.

## Boundaries
- `apps/web`: presentation and client-side form validation; no authoritative business calculations.
- `apps/api`: authentication, authorization, organization isolation, business workflows and authoritative persistence.
- `services/analytics`: derived analytics/report generation from authorized API payloads; no direct DB access.
- `apps/api/prisma`: authoritative schema and migrations.

## Engineering rules
- Every business query must be scoped to the authenticated user's organization; enforce roles on the server.
- Store money as integer paise (`BigInt`) and quantities as fixed precision decimals. Keep cash flow separate from accrual profitability.
- Inventory changes are ledger entries in a database transaction; reject negative stock. Preserve wage rates on attendance rows.
- Validate all external input. Hash passwords. Keep secrets in environment variables. Uploads must remain private and bounded.
- Use accessible labels, responsive layouts and explicit loading/error/empty states. No fabricated dashboard metrics.
- Keep migrations additive and never reset business data without explicit approval.

## Commands
`npm install`, `docker compose up -d postgres redis`, `npm run db:generate`, `npm run db:migrate`, `npm run db:seed`, `npm run dev`, `npm run build`.

## Workflow
Check `PROJECT_STATUS.md` before work. Update it after each major batch with verified results and exact remaining work. Do not describe unverified features as complete.
