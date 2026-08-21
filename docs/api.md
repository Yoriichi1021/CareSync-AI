# CareSync AI API Specification

Authentication uses a 15-minute JWT in the `HttpOnly`, `SameSite=Lax` `caresync_session` cookie. Tokens and password hashes are never returned.

## Endpoints

### Authentication
- `POST /api/auth/register` - Creates a PATIENT only.
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` - Session management.

### Doctors & Scheduling
- `GET /api/doctors`, `GET /api/doctors/:doctorId`, and `GET /api/doctors/:doctorId/slots?date=YYYY-MM-DD` - Publicly search doctors and available deterministic slots.
- `GET /api/doctor/me` - Returns the authenticated doctor's own profile, hours, and leave dates.

### Admin Management
- `POST|GET /api/admin/doctors`, `GET|PATCH /api/admin/doctors/:doctorId`, `PUT /api/admin/doctors/:doctorId/working-hours`, and `PUT /api/admin/doctors/:doctorId/leave-days`.

### Appointments & AI Clinical Context
- `POST /api/appointments/hold` - Patient acquires atomic 5-minute slot hold.
- `POST /api/appointments` - Confirm appointment with symptoms (1-4000 chars) and UUID idempotencyKey. Transactionally commits appointment and enqueues BullMQ AI job.
- `GET /api/appointments` - Lists appointments filtered by user role.
- `GET /api/appointments/:appointmentId` - Appointment consultation details with ownership enforcement.
- `GET /api/appointments/:appointmentId/ai-context` - Authorized AI-generated clinical context, status, and summary.
- `POST /api/appointments/:appointmentId/cancel` - Cancels appointment and immediately releases availability.

Hold request: `{ "doctorId": "uuid", "startsAt": "ISO-8601" }`. Confirmation additionally requires `symptoms` (1-4000 characters) and an `idempotencyKey` UUID. Errors use `{ "error": { "code", "message" } }`, including `UNAUTHENTICATED`, `FORBIDDEN`, `SLOT_UNAVAILABLE`, `IDEMPOTENCY_CONFLICT`, and `RATE_LIMITED`.
