# Operations

## Configuration

Development uses `.env.example`. Production-oriented Compose configuration is in `compose.production.yml` and its template is `.env.production.example`. Set independent, high-entropy JWT and analytics secrets, a URL-safe database password, and the exact HTTPS public origin. The internal database URL must use the same password as PostgreSQL. Keep the resulting environment file outside source control.

The production web port binds to loopback. A separately managed TLS reverse proxy is required for remote access. Forward WebSocket upgrades for `/socket.io/`, forward `/api/` to the web proxy, and configure trusted forwarding headers and rate limits at the edge. The API trusts one proxy hop. Do not expose PostgreSQL, Redis or the analytics service publicly. Validate secure cookies and origin handling through the actual TLS proxy before use.

The production Compose file includes a migration service and a worker. Review configuration, dependency advisories, resource limits, retention, monitoring, backups and access controls before any rollout. No production deployment is performed by the repository checks.

## Migrations

Use the checked-in migrations on a fresh database. The command `npm run db:migrate:deploy` applies pending migrations without resetting data. Back up and review migrations before applying them to an existing database.

For a database previously initialized with `db:push`, migration history may be absent. Compare the actual schema with the initial migration and all later migrations. Only if the initial schema matches exactly should an administrator baseline it with Prisma's `migrate resolve --applied 20261224000000_initial`, then apply the remaining migrations. A differing schema requires a reviewed reconciliation plan. Never use a reset or schema push to force a match on business data.

## Backups

Use a restricted backup location and encrypt backups at rest. For the local Compose database, a custom-format backup can be created without shell redirection of binary data in PowerShell.

```powershell
docker compose exec -T postgres pg_dump -U constructiq -d constructiq -Fc -f /tmp/constructiq-backup.dump
docker compose cp postgres:/tmp/constructiq-backup.dump .\constructiq-backup.dump
```

This database backup includes private attachments and generated reports. Store it securely and exclude it from Git. Configure automated backups and retention for a real environment. Redis contains queue state; report jobs are also recorded in PostgreSQL and queued jobs are recovered by the worker.

## Restore verification

Restore to a newly created, isolated database first. Confirm the target is a disposable verification database and that adequate disk space is available. For local Compose:

```powershell
docker compose cp .\constructiq-backup.dump postgres:/tmp/constructiq-backup.dump
docker compose exec -T postgres createdb -U constructiq constructiq_restore_check
docker compose exec -T postgres pg_restore -U constructiq --no-owner --exit-on-error -d constructiq_restore_check /tmp/constructiq-backup.dump
```

Inspect row counts, migration history and attachment access in the restored database. Plan any production recovery separately with the database owner. Do not restore over a live business database or remove volumes as a troubleshooting step.

## Troubleshooting

- Check `docker compose ps` and service logs for unhealthy dependencies.
- Check host ports 5173, 4000, 5433, 6379 and 8001 for conflicts.
- Confirm the API and worker use the same database and Redis settings. Confirm both API and analytics use the same internal token.
- For missing tables, inspect migration history and back up the database before changing schema.
- If AI is unavailable, leave the key blank to use local rules and read-only tools.
- If a report remains queued, check worker logs and analytics health. A failed report can be requested again.
- Browser session refresh requires the same origin and the refresh cookie path. Production cookies require HTTPS.
