# CareSync AI Notification & Reminder System

CareSync AI provides an asynchronous, queue-backed notification and appointment reminder pipeline.

## 1. Architecture Overview

Appointment lifecycle events trigger notifications asynchronously via BullMQ without blocking or coupling to the database transaction:

```
Patient Books Appointment
       │
       ▼
PostgreSQL Transaction Commits
(Appointment CONFIRMED)
       │
       ├─────────────────────────────────┬──────────────────────────────────┐
       ▼                                 ▼                                  ▼
BullMQ AI Queue             BullMQ Notification Queue            BullMQ Reminder Queue
[ai-clinical-context]         [caresync-notifications]             [caresync-notifications]
       │                                 │                         (Delayed until T-60m)
       ▼                                 ▼                                  │
AI Worker                         Notification Worker                       ▼
(Mock / OpenAI)                   (Mock / Resend)                  Notification Worker
```

## 2. Decoupled Booking & Failure Isolation Guarantee

- Booking and cancellation operations succeed independently of email provider availability.
- If email delivery fails, retries, or permanently exhausts attempts, the appointment remains **CONFIRMED** in PostgreSQL.
- Under no circumstances does an email delivery failure roll back or invalidate a booking transaction.

## 3. Email Provider Abstraction

- **Interface**: `EmailProvider` with `sendEmail(message: EmailMessage): Promise<EmailResult>`.
- **Default Provider**: `MockEmailProvider` (`EMAIL_PROVIDER=mock`). Fully offline, deterministic, logs safe delivery metadata without leaking clinical details.
- **Optional Provider**: `ResendEmailProvider` (`EMAIL_PROVIDER=resend`). Uses `RESEND_API_KEY` and fails safely if credentials are absent.

## 4. Supported Notification Types

1. **APPOINTMENT_CONFIRMED**: Enqueued immediately upon appointment confirmation.
2. **APPOINTMENT_CANCELLED**: Enqueued immediately upon appointment cancellation.
3. **APPOINTMENT_REMINDER**: Scheduled as a delayed BullMQ job (`REMINDER_MINUTES_BEFORE=60`).

## 5. Idempotency & Deduplication

Deterministic job IDs prevent duplicate message dispatches:
- Confirmation: `notification-confirmed-<appointmentId>`
- Cancellation: `notification-cancelled-<appointmentId>`
- Reminder: `appointment-reminder-<appointmentId>`

## 6. Cancelled Appointment Reminder Safety

Before sending any scheduled reminder, the worker inspects the database record:
- If `appointment.status !== 'CONFIRMED'`, the reminder is **SKIPPED** and logged.
- No reminder is delivered for cancelled or rescheduled consultations.

## 7. Medical Privacy Boundary

Ordinary email notifications contain strictly appointment logistics:
- Doctor name and specialization
- Appointment date, time, and reference ID
- **Excluded**: Symptoms, diagnoses, AI clinical summaries, tokens, and passwords are never included in email subjects or bodies.

## 8. Configuration

| Environment Variable | Description | Default |
|---|---|---|
| `EMAIL_PROVIDER` | Email backend (`mock` or `resend`) | `mock` |
| `RESEND_API_KEY` | Resend API key (optional) | `""` |
| `REMINDER_MINUTES_BEFORE` | Advance notice minutes for reminders | `60` |
