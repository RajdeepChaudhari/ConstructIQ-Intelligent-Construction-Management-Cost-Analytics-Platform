# API guide

All business endpoints are under `/api` and require a bearer access token except registration, login, refresh and logout. Refresh uses an HttpOnly cookie. The API derives organization and role from the authenticated user. Project managers and supervisors are restricted to assigned projects where applicable.

## Main routes

| Area | Routes |
| --- | --- |
| Authentication | `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` |
| Account | `PATCH /profile`, `POST /profile/password`, `GET/PATCH /business-settings` |
| Team | `GET/POST /users`, `PATCH /users/:id/role`, project member routes |
| Projects | `GET/POST /projects`, `PATCH /projects/:id`, `GET /projects/:id/workspace` |
| Planning | Project `/milestones`, `/tasks`, `/allocations`, `/budget-revisions`, `/billing-milestones` |
| Site reports | `GET/POST /site-reports`, draft patch, submit, review, history, photo and reference routes |
| Workforce | `GET/POST /workers`, `PATCH /workers/:id`, `POST /attendance/bulk`, `GET /attendance`, `GET /wages/summary`, worker payments |
| Stock | `GET/POST /materials`, material movements, locations, valuation, `GET/POST /stock-transfers` |
| Procurement | `GET/POST /suppliers`, `GET/POST /purchase-orders`, order approve/order/receive/payment routes |
| Expenses | `GET/POST /expenses`, decision, payments and private attachment routes |
| Billing | `GET/POST /clients`, `GET/POST /invoices`, invoice payments and PDF |
| Equipment | `GET/POST /equipment`, equipment status, details and event routes |
| Finance | `GET /finance/overview` with optional `from` and `to` dates |
| Intelligence | `GET /analytics/insights`, `GET /analytics/projects/:id`, `POST /assistant` |
| Reporting | `POST/GET /report-jobs`, `GET /report-jobs/:id/download`, project PDF/XLSX report |
| Imports | `GET /data-imports/:type/template`, `POST /data-imports/:type`, `GET /imports` |
| Notifications | `GET /notifications`, `POST /notifications/read`, `PATCH /notifications/preferences` |
| Activity | `GET /audit-events` for owners |

Paths in the table omit the `/api` prefix. The source contains the precise Zod request schemas. Money outputs are strings of integer paise. Dates use ISO formats. Do not send organization IDs as authorization.

## Imports and jobs

Import types are workers, materials, suppliers, expenses and opening_stock. Send a multipart form with a CSV or XLSX file under `file` and `confirm=false` for preview. Repeat with the same file and `confirm=true` to commit. Invalid or duplicate rows prevent the whole import. Files are limited to 5 MB and 5,000 data rows.

Create a report job with a type, format and optional project and date filters. Supported formats are pdf, xlsx and csv. The worker generates the file from the authorized snapshot. Only the requesting user can download it, and current role and project access are checked again.

## Internal analytics

FastAPI exposes authenticated endpoints under `/internal/v1`. The API supplies the shared bearer token and authorized payloads. These endpoints should remain on a private network. `/health` is the unauthenticated health endpoint.
