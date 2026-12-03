# Paradise Dental Clinic Management System

Web application for Paradise Dental Clinic: public website and booking form,
plus staff, dentist, manager and admin dashboards (queue, patients, calendar,
treatment charting, billing, expenses/inventory, analytics, reports).

## Tech stack

- **Frontend** (`frontend/`): React 18, Vite 7, Tailwind CSS 3.4, React Router 7,
  Headless UI, React Hook Form + Yup, FullCalendar, Recharts, i18next (Thai/English)
- **Backend** (`backend/`): Node.js, Express 4, Sequelize 6 (mysql2 driver), JWT auth
- **Database**: MariaDB 10.6+ (MySQL 8+ also works)
- **Tests**: Vitest + Testing Library (frontend), Jest + supertest (backend)

## Prerequisites

- Node.js 22 LTS (20.19 or newer works) and npm
- MariaDB 10.6+ or MySQL 8+, with an empty database and a user that owns it

## Local setup

1. **Install dependencies**

   ```bash
   cd backend && npm ci
   cd ../frontend && npm ci
   ```

2. **Configure the backend**: copy `backend/.env.example` to `backend/.env` and
   fill in the database settings. Generate each secret separately:

   ```bash
   openssl rand -hex 32   # JWT_SECRET
   openssl rand -hex 32   # JWT_REFRESH_SECRET (must differ from JWT_SECRET)
   openssl rand -hex 32   # ENCRYPTION_KEY (encrypts patient data; keep it safe)
   ```

   The server refuses to start while any of these is missing or invalid.

3. **Create the schema** (migrations are the only schema mechanism; the server
   refuses to start while migrations are pending):

   ```bash
   cd backend
   npm run migrate
   ```

4. **Optional demo users** (development only; refuses to run with
   `NODE_ENV=production`): `admin`, `manager`, `dentist`, `staff` and `patient`,
   all with the password `password123`.

   ```bash
   npm run seed
   ```

5. **Configure the frontend**: copy `frontend/.env.example` to
   `frontend/.env.local`. `VITE_API_BASE_URL` must point at the backend,
   including `/api` (default `http://localhost:3001/api`, matching `PORT=3001`
   in `backend/.env.example`).

6. **Run**

   ```bash
   cd backend && npm run dev     # API on http://localhost:3001
   cd frontend && npm run dev    # app on http://localhost:5173/paradise_31102026/
   ```

   The frontend is served under the GitHub Pages path by default; set
   `VITE_BASE_PATH=/` in `frontend/.env.local` to serve it from the root.

## Tests and checks

```bash
cd frontend
npm run lint
npm test               # Vitest; npm run test:watch, npm run test:coverage
npm run build

cd backend
npm test               # Jest; npm run test:watch, npm run test:coverage
```

Backend tests live in `backend/tests/` and use the Express app exported by
`backend/app.js` (no port is opened). `GET /health` reports the process is up;
`GET /ready` also checks the database connection.

## CI/CD

| Workflow | Trigger | What it does |
|---|---|---|
| `ci.yml` | push / pull request to `main`; reused by the deploy workflows | Frontend lint, tests, build; backend migrations on a fresh MariaDB 10.6 and tests; `npm audit` (high/critical fails) |
| `deploy-pages.yml` | CI succeeded on `main`, or manual | Builds the frontend and publishes it to GitHub Pages |
| `deploy.yml` | CI succeeded on `main` and variable `HOSTINGER_DEPLOY_ENABLED=true`, or manual | Builds the frontend, syncs frontend and backend to Hostinger over SSH, runs migrations, reloads the API with pm2, checks `/ready` |

Configuration needed in GitHub (Settings > Secrets and variables > Actions):

- Variable `VITE_API_BASE_URL`: API URL used by the Pages build (the build fails if missing).
- Variable `HOSTINGER_DEPLOY_ENABLED`: `true` to deploy to Hostinger automatically.
- Environment `production` secrets: `SSH_PRIVATE_KEY`, `SSH_HOST`, `SSH_USER`,
  `SSH_KNOWN_HOSTS`, `PRODUCTION_API_URL`, `PRODUCTION_URL`, optional `SSH_PORT`.
  Details are in the header of `.github/workflows/deploy.yml`.

The demo API on Render is described by `render.yaml`; set `ENCRYPTION_KEY`
(64 hex characters), `DATABASE_URL` and, if needed, `DB_SSL_CA` in the Render
dashboard. Migrations run during the Render build.

**Rollback (Hostinger):** run "Deploy to Hostinger" manually on the last good
commit. Migrations are not reverted automatically; undo one with
`npx sequelize-cli db:migrate:undo` on the server only after checking that its
`down` step is safe for the data.

## Repository layout

- `frontend/`: React application
- `backend/`: Express API (`app.js` builds the app, `server.js` starts it),
  `migrations/`, `seeders/`, `tests/`
- `docs/`: PRD, architecture, stories and QA records
- `apache-paradise.conf`: reference Apache / `.htaccess` configuration for Hostinger
- `SECURITY.md`: security practices, accepted dependency advisories, incident response
