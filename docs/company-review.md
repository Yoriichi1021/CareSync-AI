# CareSync AI — Company & Faculty Technical Review Audit

This document provides a technical evaluation of CareSync AI, analyzing architectural decisions, concurrency guarantees, security controls, and design trade-offs from the perspective of a senior technical interviewer.

---

## 1. Executive Architecture Summary

CareSync AI is an asynchronous healthcare appointment scheduling and care-coordination platform engineered with strict boundaries around transaction durability, concurrency protection, and medical privacy.

```
                  ┌──────────────────────┐
                  │ Next.js 15 Frontend  │
                  │     (App Router)     │
                  └──────────┬───────────┘
                             │ Cookie Session (HttpOnly)
                             ▼
                  ┌──────────────────────┐
                  │  Express Backend API │
                  └────┬────────────┬────┘
                       │            │
       Prisma (PostgreSQL 16)       │ ioredis (Redis 7)
       Interactive Transactions     │ Atomic Holds (NX EX 300)
                       ▼            ▼
             ┌───────────┐    ┌───────────┐
             │PostgreSQL │    │   Redis   │
             │    16     │    │  BullMQ   │
             └───────────┘    └─────┬─────┘
                                    │
                       ┌────────────┴────────────┐
                       │                         │
                       ▼                         ▼
            ┌─────────────────────┐   ┌─────────────────────┐
            │   AI Worker Queue   │   │ Notifications Queue │
            │ (Clinical Context)  │   │  (Email & Reminders)│
            └─────────────────────┘   └─────────────────────┘
                       │                         │
                       └────────────┬────────────┘
                                    │
                                    ▼
                       ┌─────────────────────┐
                       │   Calendar Queue    │
                       │(Google Sync / OAuth)│
                       └─────────────────────┘
```

---

## 2. Strongest Technical Decisions

1. **Deterministic PostgreSQL Concurrency Invariant:**
   - Instead of relying solely on in-memory locks or Redis, CareSync enforces a partial unique index `Appointment_active_doctor_start_unique` on `(doctorId, startsAt)` for `CONFIRMED` and `COMPLETED` records.
   - **Empirical Guarantee:** In a live 10-simultaneous request race condition test, exactly 1 request commits (HTTP 201) while 9 conflict safely (HTTP 409). Active DB appointment count remains strictly 1.

2. **Complete Asynchronous Decoupling & Failure Isolation:**
   - External dependencies (AI summary, email notification, Google Calendar sync) are never invoked within database transactions.
   - If OpenAI, Resend, or Google Calendar API experience complete outages, local booking and cancellation transactions still succeed without latency or rollback cascades.

3. **Multi-Tenant Data Isolation & IDOR Protection:**
   - Every appointment, AI context, and notification endpoint enforces ownership validation server-side (`patientId === auth.userId` or `doctor.userId === auth.userId`).
   - Unauthorized attempts return HTTP 403 Forbidden.

4. **Zero-Credential Offline Demonstrability:**
   - All cloud integrations (AI, Email, Calendar) have mock provider implementations enabled by default (`AI_PROVIDER=mock`, `EMAIL_PROVIDER=mock`, `CALENDAR_PROVIDER=mock`).
   - Any evaluator can clone the repository, start Docker containers, and run full test suites without needing API keys or cloud subscriptions.

5. **Medical Privacy & Data Minimization:**
   - Normal notification emails and Google Calendar events contain strictly logistical metadata (Doctor name, time, reference ID). Patient symptoms, diagnoses, and AI summaries are strictly excluded from email subjects, bodies, and calendar descriptions.

---

## 3. Evaluator Q&A / Likely Interview Questions

### Q1: Why use both Redis slot holds and a PostgreSQL unique constraint?
> **Answer:** Redis holds provide a fast, responsive user experience with atomic 5-minute reservations and countdown timers, preventing other users from selecting a slot currently being filled out. The PostgreSQL partial unique constraint serves as the immutable source of truth, guaranteeing zero double-bookings even under distributed race conditions or Redis restarts.

### Q2: How does CareSync handle cancelled appointment reminders?
> **Answer:** BullMQ delayed jobs are scheduled in advance (`REMINDER_MINUTES_BEFORE=60`). When the delayed job is processed by the worker, it queries PostgreSQL to verify `appointment.status === 'CONFIRMED'`. If the appointment was cancelled in the interim, the reminder is skipped without sending.

### Q3: How are Google Calendar OAuth tokens protected?
> **Answer:** Tokens are encrypted at rest using AES-256-GCM authenticated encryption before database persistence. OAuth state values are 24-byte cryptographically secure random strings stored in Redis with a 10-minute TTL and single-use validation to prevent CSRF attacks.

---

## 4. Known Technical Limitations & Honest Non-Claims

1. **Not HIPAA Compliant:** Built as an educational/demonstration platform; not certified for production hospital deployments.
2. **No MFA / Refresh Token Rotation:** Relies on 15-minute HttpOnly session cookies; production deployments would require WebAuthn/FIDO2 MFA.
3. **Local Docker Ports:** PostgreSQL (5432) and Redis (6379) are exposed on localhost for developer convenience; in production, these must be enclosed within private VPC subnets.
