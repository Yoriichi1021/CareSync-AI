# Phase 2 API

Authentication uses a 15-minute JWT in the `HttpOnly`, `SameSite=Lax` `caresync_session` cookie. Tokens and password hashes are never returned.

- `POST /api/auth/register` creates a PATIENT only.
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` manage sessions.
- Authenticated users can use `GET /api/doctors`, `GET /api/doctors/:doctorId`, and `GET /api/doctors/:doctorId/slots?date=YYYY-MM-DD`.
- ADMIN only: `POST|GET /api/admin/doctors`, `GET|PATCH /api/admin/doctors/:doctorId`, `PUT /api/admin/doctors/:doctorId/working-hours`, and `PUT /api/admin/doctors/:doctorId/leave-days`.
- `GET /api/doctor/me` returns the authenticated doctor's own profile, hours, and leave dates.
- PATIENT only: `POST /api/appointments/hold` and `POST /api/appointments`.
- Authenticated users: `GET /api/appointments`, `GET /api/appointments/:appointmentId`, `POST /api/appointments/:appointmentId/cancel`; ownership is checked server-side.

Hold request: `{ "doctorId": "uuid", "startsAt": "ISO-8601" }`. Confirmation additionally requires `symptoms` (1-4000 characters) and an `idempotencyKey` UUID. Errors use `{ "error": { "code", "message" } }`, including `UNAUTHENTICATED`, `FORBIDDEN`, `SLOT_UNAVAILABLE`, `IDEMPOTENCY_CONFLICT`, and `RATE_LIMITED`.
