# Project status

## Handoff

The application source, migrations, local setup and GitHub verification workflow are present. No deployment or GitHub push was performed. The workspace did not contain a Git repository when checked.

The updated app is running locally at http://localhost:5173. Docker Compose services are up, the Redis scheduler is registered, and authenticated project, analytics, finance and notification reads returned HTTP 200. The existing local database was checked against the initial migration, backed up to an ignored `constructiq-before-local-update.dump` file, and updated with the additive migrations. No business records were reset.

## Implemented

- Organization registration, login, rotating refresh tokens, role checks, project assignments, profile and business settings.
- Project workspaces, weighted milestones, tasks, budget revisions and allocations, billing milestones, site report drafts and review, private photos and links to existing records.
- Worker records, bulk attendance, historical wage and overtime rates, advances and payment ledgers.
- Inventory movements, source-location transfers, weighted-average valuation, supplier orders and approvals, partial receipts and supplier payments.
- Expenses, approvals, private receipts and payment records. Clients, invoices, partial payments and invoice PDF downloads.
- Portfolio filters and charts, recorded cash flow, optional Gemini tool selection, local read-only assistant, rule-based findings, statistical flags and forecast baselines.
- BullMQ notification scans and report jobs, Socket.IO notification updates, notification preferences, CSV/XLSX import previews and confirmations, PDF/XLSX/CSV report history.
- Versioned Prisma migrations, Compose configurations, environment templates, backup and restore guidance, CI checks.

## Verified locally

- Prisma Client generation and schema validation succeeded.
- All checked-in migrations applied to isolated in-memory PostgreSQL. Columns, indexes, constraints and enum values match Prisma-generated SQL.
- Isolated API integration passed for registration, refresh rotation, cross-organization denial, role denial, wage history, attendance, stock transfers and consumption, purchase approval, budget revisions, expenses, partial payments and site submission.
- Node, Vitest/Supertest and React Testing Library tests passed.
- Python analytics and document tests passed, including import validation, report formats and insufficient-data behavior.
- Vite production build passed.
- Playwright desktop and mobile login/analytics smoke tests passed with mocked API responses.

## Remaining before production acceptance

- Run the complete browser workflow against a dedicated real PostgreSQL, Redis and FastAPI environment. Current browser tests use mocked API responses, and the isolated API suite uses PGlite.
- Verify the latest Compose images, worker scheduling, Socket.IO behavior, TLS proxy configuration, backup restoration and production migration procedure in a separate test environment. No deployment was performed here.
- Review npm advisories. The audit reported four high-severity findings through Prisma CLI transitive dependencies, with an automatic fix requiring a major Prisma upgrade. Review the advisories and test any upgrade before release.
- Complete a comprehensive authorization and concurrency matrix, including private file access and financial corrections. Current integration coverage is representative.
- Audit activity logging is best effort after successful responses. A production-grade immutable, transaction-bound audit trail and formal reversal workflows remain needed.
- Site report PDF exports currently use the tabular report format. Invoice tax configuration, full statutory billing, unit normalization across different supplier units, and payroll compliance are not implemented.
- Full project workspace tabs and global search, server-side pagination across all lists, detailed report branding, multilingual assistant answers, persisted conversations and advanced accessibility review remain partial.
- Live Gemini calls were not tested. Forecasts require sufficient real history and are estimates.

## Decisions

- Business data is owned by the Node API and PostgreSQL. Python receives authorized snapshots.
- Monetary totals use integer paise. Cash payments and approved incurred expenses are separate. See [Accounting](docs/ACCOUNTING.md).
- Unknown inventory costs stay unknown until stock is exhausted. No synthetic forecast is used for insufficient history.
- Existing databases must be backed up and reconciled before migration baselining. See [Operations](docs/OPERATIONS.md).
