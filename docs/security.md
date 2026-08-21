# Phase 2 security notes

CareSync is a learning project and does **not** claim HIPAA compliance. Passwords are bcrypt-hashed; session JWTs are short-lived HttpOnly cookies, never localStorage. Cookie `Secure` is enabled in production and `SameSite=Lax` reduces cross-site form attacks. State-changing requests with an Origin header must match `FRONTEND_URL`.

All protected routes use server-side authentication and role checks. Appointment read/cancel routes verify patient ownership or doctor assignment. Client-supplied patient IDs and roles are ignored. Zod validates UUIDs, credentials, dates, working-hour ranges, slot durations, and symptoms; raw symptoms are rendered by the frontend as text, not HTML.

Redis provides atomic `NX EX 300` holds and basic rate limits for registration, login, holds, and confirmations. A Redis outage fails hold/booking safely; PostgreSQL remains the appointment authority. PostgreSQL outages do not fall back to an unsafe booking store. `.env`, dependencies, and build outputs are ignored; local Compose credentials and `SEED_DEMO_PASSWORD` are development-only.

Remaining limits: no refresh-token rotation, distributed CSRF token, account recovery, production audit monitoring, or external provider integration. Do not expose local Docker PostgreSQL/Redis ports publicly.
