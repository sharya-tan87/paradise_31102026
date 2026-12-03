# Security

This system stores patient health information (contact details, medical
history, allergies, medications, treatment records). Treat every environment
that holds real patient data as sensitive, and handle it in line with Thailand's
Personal Data Protection Act (PDPA).

## Reporting a vulnerability

Report suspected vulnerabilities privately to the repository owner (GitHub
private vulnerability reporting, or direct contact). Do not open a public issue
containing exploit details or patient data.

## Secrets and configuration

- All configuration comes from environment variables, documented in
  `backend/.env.example` and `frontend/.env.example`. `.env` files are never
  committed (see `.gitignore`).
- Generate `JWT_SECRET`, `JWT_REFRESH_SECRET` and `ENCRYPTION_KEY` with
  `openssl rand -hex 32`, separately for each environment. The server refuses to
  start if any of them is missing or malformed.
- `VITE_*` variables are compiled into the public JavaScript bundle; never put a
  secret in one.
- CI generates throwaway secrets per run. Deployment credentials live only in
  GitHub environment secrets and the hosting dashboards.
- Credentials that were ever committed to this repository (including its
  history) must be considered leaked and rotated.

## Patient data at rest

- `phone`, `medicalHistory`, `allergies` and `currentMedications` are encrypted
  in the application with AES-256-GCM (`backend/utils/encryption.js`); the
  database only ever holds ciphertext. Exact-match phone lookup uses a keyed
  HMAC (`phoneHash`), never the plaintext.
- `ENCRYPTION_KEY` cannot be changed or lost without losing access to that
  data. Store it in a password manager or secret store, separately from
  database backups.

## Database

- Run the application with a dedicated database user that has privileges on
  the application database only, no global privileges and no `GRANT OPTION`.
  Restrict the user's host to the application server.
- Schema changes go through migrations only (`npm run migrate` in `backend/`);
  the server never creates or alters tables.
- For a database reached over a network, set `DB_SSL=true` (certificate
  verification stays on) and `DB_SSL_CA` when the provider uses a private CA.
- Back up the database daily, keep backups encrypted, and test a restore
  periodically:

  ```bash
  mysqldump --single-transaction -u <admin-user> -p <database> > backup_$(date +%Y%m%d_%H%M%S).sql
  ```

## Application controls

- Authentication: short-lived JWT access tokens plus rotating refresh tokens
  stored server-side; logout and password changes revoke refresh tokens;
  deactivated accounts lose access immediately.
- Authorization: every route lists the exact roles it admits (no implicit role
  hierarchy).
- Failed logins are rate limited and accounts lock after repeated failures,
  without revealing whether a username exists.
- Uploads: JPEG, PNG and WebP only, at most 5 MB, type checked from the file
  content, stored under a server-generated name.
- Error responses never contain stack traces, SQL or internal error messages.

## Dependencies

CI fails when `npm audit --omit=dev` reports a high or critical advisory in
either package. Known moderate advisories that remain, with the reason they are
accepted (reviewed 2026-11-30):

| Package (path) | Advisory | Why it is accepted |
|---|---|---|
| `uuid` < 11.1.1 (via `sequelize` 6) | GHSA-w5hq-g745-h8pq, missing bounds check when a `buf` argument is passed to v3/v5/v6 | Sequelize 6 pins `uuid` ^8 and only calls v1/v4 without `buf`; no fixed Sequelize 6 release exists. |
| `glob`, `minimatch`, `editorconfig`, `js-beautify` (via `sequelize-cli`) | GHSA-3g3m-2fjr-6pw4 (glob AbortSignal), minimatch pattern ReDoS | Used only by `sequelize-cli` to format files it generates, with patterns from its own code. Not reachable from HTTP requests. The only "fix" npm offers is downgrading `sequelize-cli`. |

Development-only tools (Jest, nodemon) carry further moderate `glob` and
`minimatch` advisories; they never run in production.

## Production checklist

- [ ] Fresh secrets generated for this environment; `ENCRYPTION_KEY` stored safely
- [ ] Dedicated least-privilege database user; TLS to the database if remote
- [ ] `npm run migrate` applied; demo seed users NOT created
- [ ] HTTPS only (HSTS enabled once HTTPS is confirmed)
- [ ] `FRONTEND_URL` set to the real frontend origin (CORS)
- [ ] Automated, encrypted database backups with a tested restore
- [ ] Logs reviewed regularly and kept free of patient data

## Incident response

1. Contain: rotate the affected credentials (database password, JWT secrets,
   deploy keys); rotating the JWT secrets signs everyone out.
2. Investigate: application logs (`backend/logs/`), database logs, recent
   deployments and schema changes.
3. Recover: restore from a known-good backup if data integrity is in doubt.
4. Notify: under PDPA, a breach that risks individuals' rights must be reported
   to the PDPC within 72 hours of becoming aware of it, and affected patients
   informed when the risk is high.
5. Document the incident and the follow-up actions.
