# Phase 6 Security Architecture & Hardening Analysis

CareSync AI is an educational demonstration platform and is **not** HIPAA compliant. See [`docs/threat-model.md`](./threat-model.md) for detailed asset classification and [`docs/operations.md`](./operations.md) for observability runbooks.

## Core Security Controls

- **Authentication & Sessions**: Passwords hashed using bcrypt (12 rounds). Authentication uses short-lived JWTs (15 min) delivered in `HttpOnly`, `SameSite=Lax` cookies. Tokens and password hashes are never returned to clients. Cookie `Secure` flag is enabled in production.
- **Server-Side Authorization & RBAC**: Role verification (`ADMIN`, `DOCTOR`, `PATIENT`) happens entirely on the server. Registration endpoint strictly assigns `PATIENT` role; doctor creation is restricted to `ADMIN`.
- **Data Isolation & IDOR Defense**: Appointment, AI context, notification, and calendar endpoints enforce ownership checks: patients can only access their own records; doctors can only access assigned appointments; unauthorized access attempts return HTTP 403.
- **Token Encryption at Rest**: Doctor Google Calendar OAuth 2.0 access and refresh tokens are encrypted prior to PostgreSQL storage using **AES-256-GCM** authenticated encryption with an environment-provided key (`CALENDAR_TOKEN_ENCRYPTION_KEY`). Decrypted tokens and authorization codes are strictly redacted from logs.
- **OAuth CSRF & State Validation**: OAuth state values are cryptographically generated (`crypto.randomBytes(24)`), stored in Redis with strict 10-minute TTLs, validated upon callback, and atomically deleted to prevent replay attacks.
- **Email & Calendar Privacy Boundary**: Notification payloads and calendar event summaries contain strictly logistical details (Doctor name, specialization, time, reference ID). Patient symptoms, diagnoses, and AI summaries are never included in email or calendar descriptions.
- **Input Validation & Sanitization**: All incoming payloads and query parameters are strictly validated using Zod schemas (UUID format, date strings, symptom length 1–4000 characters, working hour ranges, slot durations 15/30/60m).
- **Rate Limiting**: Sliding-window rate limiting in Redis on authentication (`/auth/login`, `/auth/register`), holds (`/appointments/hold`), bookings (`/appointments`), and calendar integration (`/calendar/*`).
- **AI Prompt Injection Defense**: Patient symptom input is treated strictly as untrusted user data. The AI system instructions remain authoritative, and prompt injection attempts cannot override formatting, trigger commands, or suppress medical disclaimers.
- **Medical Safety Boundary**: AI output is strictly non-diagnostic and non-prescriptive. Every AI-generated summary includes a mandatory clinical review notice informing clinicians that they retain sole diagnostic authority.
- **Failure Isolation**: Asynchronous BullMQ queues ensure booking and cancellation transactions succeed independently of AI worker, email provider, or Google Calendar API availability.
- **Structured Logging & Observability**: Correlation IDs (`X-Request-Id`) attached to every request. Logs output safe JSON records without passwords, tokens, or sensitive patient symptoms.
- **Security Headers**: Strict Helmet configuration enforcing Content Security Policy (`frameguard: deny`, `objectSrc: none`), Referrer Policy, and strict origin validation on state-changing API requests.

## Practical Threat Model & Mitigations

1. **Double Booking**: Protected via PostgreSQL partial unique index `Appointment_active_doctor_start_unique` on `(doctorId, startsAt)` for `CONFIRMED` and `COMPLETED` appointments, backed by pre-booking validation and Redis atomic holds.
2. **Concurrent Booking Race**: Validated via interactive transaction; the database unique constraint rejects duplicate inserts under race conditions (HTTP 409).
3. **Repeated Confirmation**: Deduplicated via unique constraint `(patientId, idempotencyKey)`. Identical requests return the original appointment idempotently without creating duplicate records.
4. **OAuth State Hijacking / CSRF**: Server-side generation and Redis validation of state prevents cross-site request forgery or unauthorized token binding.
5. **Plaintext Credential Exposure**: Tokens encrypted at rest with AES-256-GCM; raw credentials are never sent to browser frontends.
6. **Patient ID Spoofing**: Patient ID is extracted directly from the verified session token; client-supplied patient IDs are ignored.
7. **Doctor ID Spoofing / Privilege Escalation**: Role checks and doctor profile linkages are enforced server-side.
8. **Unauthorized Appointment, AI & Notification Access**: Server asserts `patientId === userId` or `doctor.userId === userId` or `role === ADMIN`.
9. **Redis Hold Theft**: Hold values store `{ patientId }`; booking verifies hold ownership before proceeding.
10. **Expired Hold Misuse**: Redis key TTL (300s) automatically purges stale holds; booking fails if hold is absent or expired.
11. **Prompt Injection & Autonomous Diagnosis**: Symptoms are framed strictly as untrusted input. Mock and LLM providers summarize symptoms without executing injected instructions.
12. **Cancelled Appointment Reminder Leak**: The reminder worker checks `appointment.status === 'CONFIRMED'` before sending; reminders for cancelled appointments are automatically skipped.
13. **Provider Outage Cascades**: Booking never awaits external AI, email, or Google Calendar APIs; failures are handled asynchronously with retry backoff and error logging.
14. **Malicious Symptom Input & XSS**: Symptom text is validated, length-capped, and rendered safely as plain text in React.
15. **SQL Injection**: Parameterized queries enforced across all database interactions by Prisma ORM.
16. **CSRF Protection**: `SameSite=Lax` session cookies combined with `Origin` verification for state-changing requests against `FRONTEND_URL`.

## Known Limitations

- No refresh-token rotation or multi-factor authentication (MFA).
- No production-grade SIEM/audit ingestion pipeline.
- Local Docker ports (5432, 6379) must not be exposed publicly.
