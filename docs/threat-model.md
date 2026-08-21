# CareSync AI Threat Model

CareSync AI is an educational healthcare coordination platform designed with strong defense-in-depth principles. This document specifies the threat landscape, core assets, attacker profiles, and implemented security controls.

---

## 1. Protected Assets & Data Classification

| Asset | Classification | Storage Location | Protection Mechanisms |
| :--- | :--- | :--- | :--- |
| **User Credentials** | Highly Confidential | PostgreSQL (`User.passwordHash`) | bcrypt (12 rounds) with salt |
| **Session State** | Confidential | HttpOnly Cookie (`caresync_session`) | 15-minute JWT, SameSite=Lax, Secure in prod |
| **Doctor Google OAuth Tokens** | Highly Confidential | PostgreSQL (`CalendarIntegration`) | AES-256-GCM authenticated encryption at rest |
| **OAuth State Values** | Confidential | Redis (`oauth_state:<state>`) | 24-byte random, 10m TTL, atomic single-use |
| **Patient Symptoms & Notes** | Restricted Clinical | PostgreSQL (`Appointment.symptoms`) | Access restricted to patient owner and assigned doctor |
| **AI Clinical Context** | Assistive Clinical | PostgreSQL (`Appointment.preVisitSummary`) | Zod-validated, ownership-gated, non-diagnostic |
| **Notification Logs** | Operational Metadata | PostgreSQL (`Notification`, `JobLog`) | Clinical privacy sanitization (no symptoms in email) |
| **Audit Logs** | Security Audit | PostgreSQL (`AuditLog`) | Append-only security tracking |

---

## 2. Attacker Profiles & Trust Boundaries

1. **Unauthenticated External Attacker:** Attempts credential stuffing, API enumeration, SQL injection, NoSQL injection, and CSRF.
2. **Malicious Patient:** Attempts privilege escalation to DOCTOR/ADMIN, horizontal IDOR to access other patients' medical notes or notifications, and race condition slot theft.
3. **Malicious Doctor:** Attempts horizontal access to other clinicians' schedules, appointments, or Google Calendar credentials.
4. **Third-Party Provider Outage / Man-in-the-Middle:** OpenAI, Resend, or Google Calendar API failure, network latency, or credential revocation.

---

## 3. Threat Analysis & Mitigated Vectors

### A. Authentication & Session Hijacking
- **Threat:** Credential stuffing, brute force, token theft via XSS, or cookie tampering.
- **Mitigation:**
  - Sliding window rate limiting on `/api/auth/login` (10 req / 10m).
  - Short-lived JWTs (15 min) in `HttpOnly`, `SameSite=Lax` cookies.
  - Zero token exposure to client-side JavaScript (`localStorage`/`sessionStorage`).
  - Passwords hashed with bcrypt (cost factor 12).

### B. Insecure Direct Object References (IDOR) & Privilege Escalation
- **Threat:** Attacker substitutes UUIDs in `/api/appointments/:id`, `/api/appointments/:id/ai-context`, or `/api/appointments/:id/notifications` to read or modify another user's records.
- **Mitigation:**
  - Every endpoint verifies ownership at the database query layer:
    - Patient can only view appointments where `patientId === auth.userId`.
    - Doctor can only view appointments where `doctor.userId === auth.userId`.
    - Unauthorized requests fail with `HTTP 403 FORBIDDEN`.
  - Admin endpoints verify `auth.role === 'ADMIN'` server-side.

### C. Booking Concurrency & Double-Booking Races
- **Threat:** 10 simultaneous requests compete for a single appointment slot.
- **Mitigation:**
  - Redis atomic hold lock (`SET key value NX EX 300`).
  - Interactive PostgreSQL transaction (`prisma.$transaction`).
  - Database-enforced partial unique constraint `Appointment_active_doctor_start_unique` on `(doctorId, startsAt)` for `CONFIRMED` and `COMPLETED` appointments.
  - Conflicting requests receive `HTTP 409 SLOT_UNAVAILABLE`.

### D. Google OAuth & Token Exploitation
- **Threat:** CSRF state spoofing, token leakage, or plaintext database compromise.
- **Mitigation:**
  - Random 24-byte cryptographically secure state stored in Redis (10m TTL).
  - Single-use state consumption upon callback.
  - Tokens exchanged server-side and encrypted with AES-256-GCM before DB insertion.
  - Token secrets and authorization codes are redacted from logs and client responses.

### E. AI Prompt Injection & Medical Misuse
- **Threat:** Patient submits malicious instructions in symptom field to alter diagnosis or hijack clinical context output.
- **Mitigation:**
  - Symptoms framed strictly as untrusted patient data in AI prompts.
  - Structured output validation with Zod schemas.
  - Non-diagnostic clinical review disclaimer attached to all AI intake summaries.
  - AI failure isolation: AI queue errors never abort confirmed appointments.

### F. Injection, XSS, & Request Smuggling
- **Threat:** SQL injection, command injection, XSS via rendered symptom text, or oversized payload DoS.
- **Mitigation:**
  - Prisma ORM parameterized queries for all database operations.
  - Helmet CSP headers (`frameguard: deny`, strict `scriptSrc`, `objectSrc: none`).
  - Express body parser capped at `32kb`.
  - React default contextual escaping for text output.

---

## 4. Operational Limitations & Non-Claims

- **Not HIPAA Compliant:** Built as an architectural demonstration; no BAA agreements or certified audit pipelines.
- **No MFA / Refresh Rotation:** Relies on 15-minute HttpOnly session cookies; production deployments should integrate FIDO2/WebAuthn and refresh-token rotation.
