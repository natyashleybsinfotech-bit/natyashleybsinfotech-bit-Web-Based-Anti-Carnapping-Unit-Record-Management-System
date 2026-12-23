# API Reference

The Flask REST API is mounted at `/api`. It uses JSON and session-cookie
authentication. The React frontend sends requests with `credentials: "include"`.

## Authentication

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/login` | Sign in |
| POST | `/api/auth/logout` | Sign out |
| GET | `/api/auth/me` | Read the current session |
| POST | `/api/auth/change-password` | Change the current password |
| POST | `/api/auth/forgot-password` | Send a temporary password to the registered email |

## Dashboard and records

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/dashboard` | Role-specific dashboard totals |
| GET, POST | `/api/users` | List or create users |
| GET, PUT, DELETE | `/api/users/<user_id>` | Read, update, or delete a user |
| POST | `/api/users/<user_id>/toggle-status` | Toggle user status |
| POST | `/api/users/<user_id>/reset-password` | Generate a new password |
| GET, POST | `/api/cases` | List/filter or create cases |
| GET, PUT | `/api/cases/<reference_no>` | Read or update a case |
| GET | `/api/queue` | Queue entries and status counts |
| GET | `/api/reports` | Weekly, monthly, or annual report data |
| GET | `/api/activity-log` | Paginated activity history |
| GET | `/api/hotspots` | Barangay hotspot and district data |
| GET | `/api/police-stations` | Police station lookup data |
| GET | `/api/districts` | Manila district lookup data |
| GET | `/api/officers` | Active officer lookup data |

## Database operations

| Method | Endpoint | Purpose |
|---|---|---|
| GET, POST | `/api/backups` | List or create database backups |
| POST | `/api/backups/<name>/restore` | Restore a backup |
| DELETE | `/api/backups/<name>` | Delete a backup |
| GET | `/api/backups/<name>/download` | Download a backup |
| GET | `/api/export/<format>` | Download SQL, PDF, Excel, or CSV |

## Public tracking

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/track/<reference_no>` | Track a case without authentication |

## Query parameters

- `/api/cases` accepts `search`, `status`, `barangay`, `start_date`,
  `end_date`, `page`, and `per_page`.
- `/api/reports` accepts `period=weekly|monthly|annually` and optional
  `start_date` and `end_date`.
- Date values use `YYYY-MM-DD`.

## Response conventions

- Successful JSON responses use HTTP 2xx.
- Authentication failures return HTTP 401.
- Role failures return HTTP 403.
- Invalid input returns HTTP 400.
- Unexpected server errors return HTTP 500.
- File exports return a downloadable file rather than JSON.
