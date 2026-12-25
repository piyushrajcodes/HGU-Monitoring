# Express API gateway

Express is the frontend-facing API gateway. It performs authentication,
validation, authorization, and proxying; it does not calculate ML scores or
store the historical sensor dataset. Historical readings and model outputs
come from the supplied data through Flask. PostgreSQL stores portal users,
roles, anomaly actions, model registry records, revoked JWT IDs, and audit
events through the Flask SQLAlchemy repository.

## Local setup

Run commands from the project root unless noted.

1. From the project root, copy `.env.example` to `.env` (the Express service
   reads this root-level file, not `express-server\.env`):

   ```powershell
   Copy-Item .env.example .env
   ```

   Generate two distinct secrets locally:

   ```powershell
   $jwtSecret = python -c "import secrets; print(secrets.token_hex(32))"
   $internalKey = python -c "import secrets; print(secrets.token_hex(32))"
   ```

   Open `.env` in VS Code and replace the template values for `JWT_SECRET` and
   `HGU_INTERNAL_API_KEY` with `$jwtSecret` and `$internalKey` respectively.
   Keep these values private; do not paste them into chat, commit them, or use
   the example placeholders.

   Set `DATABASE_URL` to a PostgreSQL database you created, for example
   `postgresql+psycopg://hgu_app:YOUR_URL_ENCODED_PASSWORD@127.0.0.1:5432/hgu_portal`.
   URL-encode special characters in the password. Never commit `.env`.

2. Install Python dependencies and apply the SQLAlchemy migration:

   ```powershell
   if (!(Test-Path .venv\Scripts\python.exe)) { py -3.13 -m venv .venv }
   .\.venv\Scripts\python.exe -m pip install -r ml-service\requirements.txt
   Set-Location ml-service
   ..\.venv\Scripts\alembic.exe upgrade head
   Set-Location ..
   ```

   The migration creates `roles`, `users`, `anomaly_actions`, `audit_logs`,
   `model_registry`, and `revoked_tokens`, and seeds the three roles. Create
   the PostgreSQL database/user before migration; the service will not create
   a database server or database for you.

3. In a VS Code terminal, start Flask:

   ```powershell
   python ml-service\run.py
   ```

   Flask listens on `127.0.0.1:5001`. Its `/internal` endpoints require the
   shared API key and are intended only for the local Express gateway.

4. In a second terminal, install and start Express:

   ```powershell
   Set-Location express-server
   npm install
   npm start
   ```

   Express listens on `127.0.0.1:3000`. CORS defaults to the Vite origin
   `http://localhost:5173`; adjust `CORS_ORIGINS` for the eventual frontend.

## Development-only demo accounts

No demo passwords are committed. To create local demo accounts, set
`DEMO_USERS_ENABLED=true` and provide `DEMO_ADMIN_PASSWORD`,
`DEMO_ENGINEER_PASSWORD`, and `DEMO_VIEWER_PASSWORD` in the untracked `.env`.
Each must be at least 10 and no more than 72 UTF-8 bytes. The email variables
default to `admin@example.local`, `engineer@example.local`, and
`viewer@example.local`; change them if desired. With Flask running, invoke:

```powershell
Set-Location express-server
npm run seed:demo
```

The script refuses to run unless `NODE_ENV=development` and the explicit
enable flag is set. Passwords are bcrypt-hashed before being sent to the
internal Flask API. Public registration (`POST /api/auth/register`) always
creates a Viewer; only an Admin can later change a user's role.

## API routes

All routes return JSON. Errors have the shape
`{"error":{"code":"...","message":"..."}}`. Protected routes require
`Authorization: Bearer <JWT>`. Tokens expire according to `JWT_EXPIRES_IN`;
logout revokes the token ID in the database.

| Method | Route | Access |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Public; creates Viewer |
| `POST` | `/api/auth/login` | Public |
| `POST` | `/api/auth/logout` | Authenticated |
| `GET` | `/api/auth/me` | Authenticated |
| `GET` | `/api/dashboard/overview` | Any role |
| `GET` | `/api/tags` | Any role; `search`, `limit`, `offset` |
| `GET` | `/api/tags/:tag_id/statistics` | Any role |
| `GET` | `/api/tags/:tag_id/history` | Any role; `start`, `end`, `limit`, `offset` |
| `GET` | `/api/anomalies` | Any role; Flask date/score/sort filters and pagination |
| `GET` | `/api/anomalies/:id/actions` | Any role |
| `POST` | `/api/anomalies/:id/acknowledge` | Engineer or Admin |
| `POST` | `/api/anomalies/:id/comment` | Engineer or Admin |
| `POST` | `/api/anomalies/:id/false-positive` | Engineer or Admin |
| `GET` | `/api/data-quality` | Any role |
| `GET` | `/api/model/status` | Any role |
| `POST` | `/api/predict` | Authenticated; returns model-not-configured until validated |
| `GET` | `/api/admin/users` | Admin |
| `PATCH` | `/api/admin/users/:id` | Admin; `role` and/or `is_active` |
| `GET` | `/api/admin/model/status` | Admin |
| `GET` | `/api/admin/audit?limit=100` | Admin |

Anomaly action IDs are reversible opaque encodings of the exact candidate
timestamp, not database IDs. Before recording an action, Express checks that
the timestamp exists in the supplied anomaly candidates. Actions are persisted
with an audit event in one SQLAlchemy transaction. T² and SPE/Q remain
separate scores; no aggregate anomaly score is invented.

## Postman quick check

1. Create a Postman environment with `baseUrl` = `http://127.0.0.1:3000`.
2. Register a Viewer with `POST {{baseUrl}}/api/auth/register` and JSON
   `{"email":"viewer@example.local","password":"<your-local-password>"}`, or
   use a seeded development account.
3. Login with `POST {{baseUrl}}/api/auth/login` and the account credentials.
   Copy `access_token` from the response into an environment variable named
   `token`.
4. Set Authorization to Bearer Token with value `{{token}}`, then try
   `GET {{baseUrl}}/api/dashboard/overview`,
   `GET {{baseUrl}}/api/tags?limit=10`, and
   `GET {{baseUrl}}/api/anomalies?limit=10`.
5. Verify `POST {{baseUrl}}/api/predict` returns HTTP 501 with
   `prediction_not_configured`. Only seeded Engineer/Admin accounts can
   acknowledge or annotate a real candidate.

## Environment variables

Required: `JWT_SECRET` and `HGU_INTERNAL_API_KEY` (distinct random values, at
least 32 characters), plus `DATABASE_URL` for the Flask SQLAlchemy repository.
`ML_SERVICE_URL` and `PYTHON_INTERNAL_URL` default to local Flask. Optional
settings include `PORT`, `JWT_EXPIRES_IN`, `BCRYPT_ROUNDS`, `CORS_ORIGINS`,
`RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_MAX`, and
`REQUEST_TIMEOUT_MS`. See `.env.example` for the complete template and demo
account variable names.

## Tests

From the project root:

```powershell
Set-Location ml-service
..\.venv\Scripts\python.exe -m pytest tests -q
Set-Location ..\express-server
npm test
```

Python tests exercise the supplied artifacts and SQLite repository/internal
API. Node tests use a controlled Python-client double to verify HTTP behavior,
JWT revocation, role protection, proxy responses, and validation; they do not
replace testing against a configured PostgreSQL deployment. Both services log
request metadata without logging passwords, tokens, or database URLs.

The local end-to-end verification for this implementation used an isolated
SQLite database because no PostgreSQL server was available in the development
environment. For deployment, configure PostgreSQL in `DATABASE_URL` and apply
the same Alembic migration against that database.
