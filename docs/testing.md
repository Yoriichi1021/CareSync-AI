# Automated Testing & Verification

`npm test --workspace=backend` and `npm test --workspace=worker` run the complete integration and unit test suites against local Docker PostgreSQL and Redis services.

## Test Coverage

1. **Authentication & Session Management**:
   - Patient registration and password hashing.
   - Duplicate email registration rejection (HTTP 409).
   - Login credential verification and generic invalid credential rejection (HTTP 401).
   - Session issuance via HttpOnly cookies.
   - Authenticated `/api/auth/me` identity verification.
   - Anonymous access rejection on protected endpoints (HTTP 401).
   - Logout session invalidation.

2. **RBAC & Authorization**:
   - `PATIENT` blocked from admin doctor management (HTTP 403).
   - `DOCTOR` blocked from admin doctor management (HTTP 403).
   - `ADMIN` authorized for doctor management, working hours, and leave schedules.

3. **Doctor Management & Scheduling**:
   - Admin creates doctor profiles with valid slot duration (15/30/60m).
   - Invalid slot duration configuration rejected (HTTP 400).
   - Deterministic slot generation based on doctor working hours.
   - Leave day configuration blocks slot generation (zero available slots) and rejects booking attempts (HTTP 409).
   - Off-hours booking attempts rejected (HTTP 409).

4. **Redis Slot Holds & Ownership**:
   - Patient acquires atomic 5-minute Redis hold (`SET key value NX EX 300`).
   - Second patient cannot acquire or steal an already held slot (HTTP 409).
   - Expired hold TTL allows slot acquisition by other patients.
   - Booking requires matching hold ownership (patient B cannot book patient A's held slot).

5. **Booking & Transaction Safety**:
   - Symptom input length and content validation (empty/whitespace rejected with HTTP 400).
   - Transactional appointment creation verifies hold and slot bookability inside an interactive PostgreSQL transaction.
   - Redis hold key deleted atomically upon successful transaction commit.
   - Idempotency key deduplication: repeated confirmation returns original appointment without duplicating active DB records.
   - Conflicting idempotency key reuse with different parameters returns HTTP 409.

6. **Asynchronous AI Clinical-Context Pipeline**:
   - Deterministic BullMQ job ID generation (`ai-appointment-<appointmentId>`).
   - Idempotent queue insertion (repeated enqueuing does not create duplicate jobs).
   - Offline `MockAIProvider` clinical context generation and symptom keyword analysis.
   - Zod schema validation of AI outputs before database persistence.
   - PostgreSQL persistence of `preVisitSummary` and transition to `preVisitStatus: SUCCEEDED`.
   - `JobLog` audit records created with execution metadata.
   - Prompt injection defense: instructions to overwrite diagnosis or prescribe medication are treated strictly as untrusted patient text.
   - Failure isolation: appointment remains `CONFIRMED` even when AI workers or external providers are unavailable.

7. **Asynchronous Notifications & Appointment Reminders (Phase 4)**:
   - Confirmation notification enqueued with deterministic job ID (`notification-confirmed-<appointmentId>`).
   - Reminder notification scheduled with deterministic job ID (`appointment-reminder-<appointmentId>`) and calculated advance delay.
   - Cancellation notification enqueued with deterministic job ID (`notification-cancelled-<appointmentId>`).
   - Offline `MockEmailProvider` delivery execution without external API keys.
   - PostgreSQL persistence of `Notification` records and `JobLog` tracking.
   - Cancelled appointment reminder prevention: worker safely skips sending reminders if the appointment has been cancelled.
   - Privacy protection: symptoms and AI summaries are never included in email subjects or bodies.
   - Data isolation: unauthorized users receive HTTP 403 on `/api/appointments/:id/notifications`.
   - Failure isolation: appointment creation and cancellation succeed independently of email provider availability.

8. **Google Calendar & OAuth 2.0 Integration (Phase 5)**:
   - Doctor connects mock calendar provider (`POST /api/calendar/connect-mock`) for zero-credential offline evaluation.
   - Status endpoint (`GET /api/calendar/status`) accurately reflects provider and connection state.
   - Server-side OAuth state generation (`GET /api/calendar/oauth/url`) stores signed state in Redis with 10-minute TTL.
   - Invalid and expired OAuth states rejected with HTTP 400.
   - Server-side token exchange encrypts credentials using AES-256-GCM authenticated encryption prior to database storage.
   - Booking enqueues deterministic calendar creation job (`calendar-create-<appointmentId>`).
   - Worker processes event creation, updates `Appointment.calendarEventId`, and creates `CalendarEvent` record.
   - Idempotency verification: repeated execution does not duplicate calendar events.
   - Cancellation enqueues deterministic cancellation job (`calendar-cancel-<appointmentId>`) and marks `CalendarEvent` as `CANCELLED`.
   - Disconnect flow (`POST /api/calendar/disconnect`) clears stored credentials while preserving local CareSync appointment history.
   - Privacy guarantee: symptoms and AI context are strictly excluded from external calendar event descriptions.
   - Failure isolation: calendar provider failures or API outages never invalidate or roll back CareSync appointments.

9. **Real 10-Request Concurrency Test**:
   - 10 simultaneous HTTP requests (`Promise.all`) attempt to confirm an appointment for the exact same doctor and slot timestamp.
   - **Result**: Exactly 1 request succeeds (HTTP 201).
   - **Conflicts**: 9 concurrent requests are rejected (HTTP 409).
   - **PostgreSQL Database Invariant**: Direct database query asserts `count = 1` active (`CONFIRMED`/`COMPLETED`) appointment for that slot, guaranteed by the partial unique index `Appointment_active_doctor_start_unique`.

## Running the Suite

Ensure local Docker PostgreSQL and Redis are running:
```bash
docker compose up -d
npm test --workspace=backend
npm test --workspace=worker
npm run typecheck
npm run build
```
