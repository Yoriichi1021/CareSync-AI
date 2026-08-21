# CareSync AI

Healthcare Appointment & Follow-up Manager. Phase 1 is an independent, locally runnable foundation. Phase 2 will add authenticated workflows and booking APIs.

## Working in Phase 1

- A Next.js frontend, Express API, PostgreSQL schema/migration, Redis-backed worker bootstrap, and three health endpoints work locally.
- Docker Compose supplies PostgreSQL 16 and Redis 7 locally. Neon is not required.
- The deterministic seed provides one ADMIN, one DOCTOR, and two PATIENT users. The doctor has General Medicine specialization, 30-minute slots, Monday-Friday working hours, and a leave day on 2027-01-15.
- AI, email, and Google Calendar use development mock configuration. No external AI call, email delivery, OAuth flow, or scheduling API is implemented in Phase 1.

## Local setup

1. Install Node.js 24+, npm 11+, Docker Engine, and Docker Compose.
2. Copy `.env.example` to `.env` and `backend/.env`. Set a local-only `SEED_DEMO_PASSWORD` in both files. The supplied values, including the Docker database password, are development-only; replace `JWT_SECRET` outside local development.
3. Run `npm install` if dependencies are not already installed.
4. Run `docker compose up -d`. PostgreSQL listens on `localhost:5432` and Redis on `localhost:6379` for local development.
5. Run `npm run prisma:generate`, `npm run db:migrate`, and `npm run db:seed`.
6. In separate terminals run `npm run dev:backend`, `npm run dev:frontend`, and `npm run dev:worker`.
7. Open `http://localhost:3000`. API health is at `http://localhost:4000/health`.

## Health endpoints

- `GET /health` - API process status
- `GET /health/db` - PostgreSQL reachability through Prisma
- `GET /health/redis` - Redis reachability

## Development seed accounts

The development accounts are `admin@caresync.test`, `doctor@caresync.test`, `patient1@caresync.test`, and `patient2@caresync.test`. Their local password is the ignored `SEED_DEMO_PASSWORD` value. These accounts are development-only.

## Validation

Run `npm run typecheck` and `npm run build`. No automated test script exists yet; Phase 1 validation includes typechecks, builds, health checks, migration, and seed verification. This learning prototype is not HIPAA compliant and is not medical advice.

See `docs/database.md`, `docs/deployment.md`, `docs/security.md`, `docs/api.md`, and `system-design.md` for details.
