# Phase 2 local demo

Run Docker, migrate/seed, then start backend and frontend. Register a patient with `POST /api/auth/register` or the browser UI, log in, call `GET /api/doctors`, then `GET /api/doctors/:doctorId/slots?date=YYYY-MM-DD`. Send a patient cookie with `POST /api/appointments/hold`, then confirm using symptoms and a new UUID idempotency key. `GET /api/appointments` shows the result; cancellation releases its slot.

For the full repeatable demonstration run `npm test --workspace=backend`. It uses the actual Express endpoints, Docker PostgreSQL, and Redis. It launches ten simultaneous confirmation requests for one doctor/time after a valid hold. Expected and asserted result: exactly one `201`, at least nine `409`, and PostgreSQL count of active appointments for that doctor/time equals one.

Use local seed account emails only after setting your private `SEED_DEMO_PASSWORD`; do not put credentials in curl history or documentation.
