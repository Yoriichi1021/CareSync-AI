# Phase 4 Security Architecture & Threat Analysis

CareSync AI is an educational demonstration platform and is **not** HIPAA compliant.

## Core Security Controls

- **Authentication & Sessions**: Passwords hashed using bcrypt (12 rounds). Authentication uses short-lived JWTs (15 min) delivered in `HttpOnly`, `SameSite=Lax` cookies. Tokens and password hashes are never returned to clients. Cookie `Secure` flag is enabled in production.
- **Server-Side Authorization & RBAC**: Role verification (`ADMIN`, `DOCTOR`, `PATIENT`) happens entirely on the server. Registration endpoint strictly assigns `PATIENT` role; doctor creation is restricted to `ADMIN`.
- **Data Isolation**: Appointment, AI context, and notification endpoints enforce ownership checks: patients can only access their own records; doctors can only access assigned appointments; unauthorized access attempts return HTTP 403.
- **Email Privacy & Data Sanitization**: Notification payloads and email templates contain strictly logistical details (Doctor name, specialization, time, reference ID). Patient symptoms, diagnoses, and AI summaries are never included in email subjects or bodies.
- **Input Validation**: All incoming payloads and query parameters are strictly validated using Zod schemas (UUID format, date strings, symptom length 1–4000 characters, working hour ranges, slot durations 15/30/60m).
- **Rate Limiting**: Sliding-window rate limiting in Redis on authentication (`/auth/login`, `/auth/register`), holds (`/appointments/hold`), and bookings (`/appointments`).
- **AI Prompt Injection Defense**: Patient symptom input is treated strictly as untrusted user data. The AI system instructions remain authoritative, and prompt injection attempts cannot override formatting, trigger commands, or suppress medical disclaimers.
- **Medical Safety Boundary**: AI output is strictly non-diagnostic and non-prescriptive. Every AI-generated summary includes a mandatory clinical review notice informing clinicians that they retain sole diagnostic authority.
- **Failure Isolation**: Asynchronous BullMQ queues ensure booking and cancellation transactions succeed independently of AI worker or email provider availability.
- **Secret Management**: Environment variables (.env) are git-ignored. Local Docker credentials and demo seed passwords are for development only.

## Practical Threat Model & Mitigations

1. **Double Booking**: Protected via PostgreSQL partial unique index `Appointment_active_doctor_start_unique` on `(doctorId, startsAt)` for `CONFIRMED` and `COMPLETED` appointments, backed by pre-booking validation and Redis atomic holds.
2. **Concurrent Booking Race**: Validated via interactive transaction; the database unique constraint rejects duplicate inserts under race conditions (HTTP 409).
3. **Repeated Confirmation**: Deduplicated via unique constraint `(patientId, idempotencyKey)`. Identical requests return the original appointment idempotently without creating duplicate records.
4. **Patient ID Spoofing**: Patient ID is extracted directly from the verified session token; client-supplied patient IDs are ignored.
5. **Doctor ID Spoofing / Privilege Escalation**: Role checks and doctor profile linkages are enforced server-side.
6. **Unauthorized Appointment, AI & Notification Access**: Server asserts `patientId === userId` or `doctor.userId === userId` or `role === ADMIN`.
7. **Redis Hold Theft**: Hold values store `{ patientId }`; booking verifies hold ownership before proceeding.
8. **Expired Hold Misuse**: Redis key TTL (300s) automatically purges stale holds; booking fails if hold is absent or expired.
9. **Prompt Injection & Autonomous Diagnosis**: Symptoms are framed strictly as untrusted input. Mock and LLM providers summarize symptoms without executing injected instructions.
10. **Cancelled Appointment Reminder Leak**: The reminder worker checks `appointment.status === 'CONFIRMED'` before sending; reminders for cancelled appointments are automatically skipped.
11. **Provider Outage Cascades**: Booking never awaits external AI or email APIs; failures are handled asynchronously with retry backoff and error logging.
12. **Malicious Symptom Input & XSS**: Symptom text is validated, length-capped, and rendered safely as plain text in React.
13. **SQL Injection**: Parameterized queries enforced across all database interactions by Prisma ORM.
14. **CSRF Protection**: `SameSite=Lax` session cookies combined with `Origin` verification for state-changing requests against `FRONTEND_URL`.

## Known Limitations

- No refresh-token rotation or multi-factor authentication (MFA).
- No production-grade SIEM/audit ingestion pipeline.
- Google Calendar integration is reserved for Phase 5.
- Local Docker ports (5432, 6379) must not be exposed publicly.
