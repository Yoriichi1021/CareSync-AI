# Google Calendar Integration & OAuth 2.0 Specification

CareSync AI provides asynchronous Google Calendar synchronization for healthcare professionals and clinical departments. Synchronization ensures that consultations booked or cancelled in CareSync reflect accurately on the clinician's calendar without impacting booking latency, transaction boundaries, or clinical privacy.

---

## 1. Architectural Overview & Failure Isolation

Synchronization is architecturally decoupled from transactional appointment creation using **BullMQ** on **Redis**:

```
[Patient / Client]
       │
       ▼ (1) POST /api/appointments
[Express Backend API]
       │
       ├───► (2) DB Transaction (PostgreSQL 16) ──► Appointment Committed (CONFIRMED)
       ├───► (3) Slot Hold Cleared (Redis 7)
       │
       └───► (4) Non-Blocking Enqueue:
                 ├── aiQueue.add('generate-clinical-context')
                 ├── notificationQueue.add('send-confirmation')
                 ├── notificationQueue.add('send-reminder', { delay })
                 └── calendarQueue.add('sync-create-event')
```

### Critical Resiliency Rule
> **Failure Isolation:** Calendar API unavailability, network partitions, expired tokens, or provider errors **NEVER** abort, roll back, or invalidate a confirmed CareSync appointment. The appointment remains durable in PostgreSQL, and synchronization job failures transition to bounded retries or `FAILED` audit logs.

---

## 2. Server-Side OAuth 2.0 Flow & State CSRF Protection

To securely connect Google Calendar without exposing sensitive tokens to browser clients:

1. **Authorization URL Request (`GET /api/calendar/oauth/url`):**
   - Requires authenticated doctor session (`DOCTOR` role).
   - Generates a cryptographically random state parameter (`crypto.randomBytes(24)`).
   - Stores the state mapping in Redis under `oauth_state:<state>` with a strict 10-minute TTL.
   - Returns the Google OAuth 2.0 consent URL with `access_type=offline`, `prompt=consent`, and `scope=https://www.googleapis.com/auth/calendar.events`.

2. **Callback Handling (`GET /api/calendar/oauth/callback`):**
   - Validates the incoming `state` against Redis. If expired or missing, rejects with `400 INVALID_OAUTH_STATE`.
   - Atomically deletes the state key from Redis to prevent replay attacks.
   - Exchanges the authorization `code` server-side via `https://oauth2.googleapis.com/token`.
   - Never exposes tokens to browser URLs, query parameters, or client-side storage (`localStorage`/`sessionStorage`).

---

## 3. Credential Protection & Encryption-at-Rest

All access tokens and refresh tokens are encrypted prior to PostgreSQL persistence using **AES-256-GCM** (Authenticated Encryption):

- **Key Derivation:** SHA-256 hash of `CALENDAR_TOKEN_ENCRYPTION_KEY` (or `JWT_SECRET`).
- **Cipher Format:** `iv:authTag:ciphertext` (hex-encoded).
- **Tamper Resistance:** Any payload modification fails GCM authentication verification during decryption.
- **Log Hygiene:** Plaintext tokens and authorization codes are strictly redacted from application logs.

---

## 4. Provider Abstraction & Offline Demonstrability

CareSync AI implements a clean provider pattern:

```typescript
export interface CalendarProvider {
  name: string;
  createEvent(input: CalendarEventInput): Promise<CalendarEventResult>;
  deleteEvent(input: CalendarDeleteInput): Promise<CalendarDeleteResult>;
}
```

### Providers:
1. **`MockCalendarProvider` (`CALENDAR_PROVIDER=mock`, Default):**
   - 100% offline, zero-dependency provider.
   - Generates deterministic event IDs: `mock-cal-event-<appointmentId>`.
   - Enables full end-to-end evaluation without Google Cloud credentials or internet access.
2. **`GoogleCalendarProvider` (`CALENDAR_PROVIDER=google`):**
   - Connects to Google Calendar REST API v3.
   - Uses native `fetch` and auto-refreshes expired access tokens using the stored refresh token.

---

## 5. Medical Privacy & Clinical Boundary

To comply with patient data minimization standards:

- **Calendar Event Title:** `CareSync Appointment — Dr. <Doctor Name>`
- **Calendar Event Description:** Minimal logistics only:
  - Doctor Name & Specialization
  - Patient Full Name
  - CareSync Appointment Reference ID
- **Strict Prohibition:** Patient symptoms, medical history, clinical notes, prescriptions, and AI clinical summaries are **STRICTLY EXCLUDED** from calendar event payloads.

---

## 6. Cancellation & Idempotency Guarantees

- **Deterministic Job Identifiers:**
  - Create: `calendar-create-<appointmentId>`
  - Cancel: `calendar-cancel-<appointmentId>`
- **Duplicate Prevention:** Before creating an external event, the worker checks if `CalendarEvent` already exists with status `SYNCED`. If so, the operation is treated as an idempotent no-op.
- **Cancellation Sync:** When an appointment is cancelled via `POST /api/appointments/:id/cancel`, a `CALENDAR_CANCEL` job is enqueued. The worker calls `provider.deleteEvent()` and updates the `CalendarEvent` record status to `CANCELLED`.
- **Disconnect:** Doctors can disconnect at any time via `POST /api/calendar/disconnect`, purging stored tokens without affecting existing CareSync appointments.
