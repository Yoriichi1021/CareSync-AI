# CareSync AI

Phase 2 provides local authentication, RBAC, doctor management, deterministic slots, Redis holds, and transaction-backed appointment booking. PostgreSQL 16 and Redis 7 run locally through Docker Compose; Neon is not required.

## Run locally

1. Copy `.env.example` to `.env` and `backend/.env`; set a private local `SEED_DEMO_PASSWORD` in both.
2. `npm install`, `docker compose up -d`, `npm run prisma:generate`, `npm run db:migrate`, and `npm run db:seed`.
3. Run `npm run dev:backend`, `npm run dev:frontend`, and `npm run dev:worker` in separate terminals.
4. Open `http://localhost:3000`.

Patient registration is public but always creates `PATIENT`. Admin creates doctor users. Sessions are HttpOnly cookies. A patient holds a valid slot for five minutes, confirms with symptoms and an idempotency UUID, and can view/cancel only their own appointments.

Run `npm test --workspace=backend`, `npm run typecheck`, and `npm run build` for validation. Phase 3 will add asynchronous AI/email/calendar workflows; no real external provider is implemented now. This project is not HIPAA compliant and does not provide medical advice.
