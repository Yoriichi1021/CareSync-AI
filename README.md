# CareSync AI

CareSync AI is an asynchronous healthcare appointment and care-coordination platform. Phase 6 provides local authentication, RBAC, doctor management, deterministic slot generation, Redis holds, PostgreSQL concurrency protection, transaction-backed booking, asynchronous AI clinical-context preparation, queue-backed notifications and appointment reminders, asynchronous Google Calendar synchronization with OAuth 2.0, and comprehensive security, reliability, and observability hardening.

## Implementation Status

### WORKING (Phase 1 through Phase 6)
- **Authentication**: Patient registration, bcrypt password hashing, HttpOnly session cookies, login, logout, authenticated `/auth/me`.
- **RBAC**: `ADMIN`, `DOCTOR`, and `PATIENT` roles with strict server-side authorization.
- **Doctor Management**: Admin creation of doctors, specialization, slot duration (15/30/60m), working hours, and leave days.
- **Scheduling**: Deterministic slot generation from doctor working hours, leave-day blocking, existing appointment collision prevention, and release on cancellation.
- **Redis Holds**: Atomic `NX EX 300` slot holding (5-minute TTL), hold ownership verification, and hold expiry.
- **Booking Engine**: Interactive PostgreSQL transaction, symptom intake validation, idempotency key deduplication, and appointment cancellation.
- **Database Concurrency Guarantee**: PostgreSQL partial unique index `Appointment_active_doctor_start_unique` on `(doctorId, startsAt)` for `CONFIRMED` and `COMPLETED` appointments.
- **Asynchronous AI Clinical-Context Pipeline**: BullMQ queue, offline Mock AI provider, prompt injection defense, structured Zod validation, PostgreSQL persistence, and doctor clinical review interface.
- **Asynchronous Notifications & Reminders**: BullMQ queue, offline Mock email provider, optional Resend provider, deterministic job IDs, confirmation emails, cancellation emails, pre-appointment reminders, and cancelled reminder prevention.
- **Google Calendar & OAuth 2.0 Integration**: Server-side OAuth flow with signed Redis state CSRF protection, AES-256-GCM token encryption at rest, offline MockCalendarProvider (default), optional Google provider, asynchronous creation/cancellation sync via BullMQ, and doctor calendar management interface.
- **Security & Observability Hardening (Phase 6)**: Request correlation IDs (`X-Request-Id`), structured JSON logging, strict Content Security Policy headers, IDOR verification across all resource endpoints, comprehensive `/health/ready` probe, and graceful shutdown handlers.
- **Data Isolation**: Patients can only access their own appointments, AI context, and notifications; doctors can only access assigned appointments.
- **Rate Limiting**: Route-specific sliding window rate limits for auth, holds, bookings, and calendar endpoints.
- **Automated & Concurrency Testing**: Integration and security test suites verifying full lifecycle, AI queue processing, notification pipeline, calendar sync, IDOR defense, and 10 simultaneous booking attempts (1 success, 9 conflicts, 1 active DB record).
- **Frontend UI**: Patient booking flow (search, slot selection, hold timer, symptom intake, confirmation), doctor dashboard with AI clinical context review and calendar integration settings, and admin management panel.

### MOCK / DEVELOPMENT
- **AI Provider**: Offline MockAIProvider is the default; optional OpenAI-compatible provider is configurable.
- **Email Provider**: Offline MockEmailProvider is the default; optional Resend provider is configurable.
- **Calendar Provider**: Offline MockCalendarProvider is the default; optional GoogleCalendarProvider is configurable.
- **Background Worker & Jobs**: Worker runner using BullMQ for asynchronous AI context, notifications, and calendar sync.

### NOT IMPLEMENTED (Reserved for Future Phases / Production Hardening)
- Phase 7: Final deployment, demonstration, and company-review audit.
- Production HIPAA compliance and SIEM audit monitoring pipelines.
- Refresh-token rotation and multi-factor authentication (MFA).

## Run locally

1. Copy `.env.example` to `.env` and `backend/.env`; set a private local `SEED_DEMO_PASSWORD` in both.
2. `npm install`, `docker compose up -d`, `npm run prisma:generate`, `npm run db:migrate`, and `npm run db:seed`.
3. Run `npm run dev:backend`, `npm run dev:frontend`, and `npm run dev:worker` in separate terminals.
4. Open `http://localhost:3000`.

## Validation

Run the following commands:
- `npm test --workspace=backend` (Runs full integration suite, security audit suite, and real 10-request concurrency test)
- `npm test --workspace=worker` (Runs worker AI, notification, and calendar unit test suites)
- `npm run typecheck` (Type checks frontend, backend, worker)
- `npm run build` (Builds frontend, backend, worker)

*Note: CareSync AI is a learning/demonstration project, is not HIPAA compliant, and does not provide medical advice.*
