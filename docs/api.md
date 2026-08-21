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

### Appointments & Asynchronous Pipelines
- `POST /api/appointments/hold` - Patient acquires atomic 5-minute slot hold.
- `POST /api/appointments` - Confirm appointment with symptoms (1-4000 chars) and UUID idempotencyKey. Transactionally commits appointment, enqueues AI clinical context job, enqueues confirmation notification, schedules reminder, and enqueues Google Calendar synchronization.
- `GET /api/appointments` - Lists appointments filtered by user role.
- `GET /api/appointments/:appointmentId` - Appointment consultation details with ownership enforcement.
- `GET /api/appointments/:appointmentId/ai-context` - Authorized AI-generated clinical context, status, and summary.
- `GET /api/appointments/:appointmentId/notifications` - Authorized appointment notification delivery history.
- `POST /api/appointments/:appointmentId/cancel` - Cancels appointment, immediately releases availability, enqueues cancellation notification, and enqueues calendar event cancellation.

### Google Calendar & OAuth 2.0
- `GET /api/calendar/oauth/url` - Doctor initiates Google Calendar OAuth flow with signed state.
- `GET /api/calendar/oauth/callback` - Server-side OAuth callback handling and token encryption.
- `POST /api/calendar/connect-mock` - Connects mock calendar provider for zero-credential offline evaluation.
- `POST /api/calendar/disconnect` - Disconnects calendar integration and clears encrypted tokens.
- `GET /api/calendar/status` - Returns doctor's calendar connection status and provider.

Hold request: `{ "doctorId": "uuid", "startsAt": "ISO-8601" }`. Confirmation additionally requires `symptoms` (1-4000 characters) and an `idempotencyKey` UUID. Errors use `{ "error": { "code", "message" } }`, including `UNAUTHENTICATED`, `FORBIDDEN`, `SLOT_UNAVAILABLE`, `IDEMPOTENCY_CONFLICT`, and `RATE_LIMITED`.
