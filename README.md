# CareSync AI

CareSync AI is an asynchronous healthcare appointment scheduling and care-coordination platform. Designed with enterprise-grade engineering principles, it provides transaction-safe booking, Redis atomic slot holds, database-enforced concurrency protection, asynchronous AI clinical-context preparation, queue-backed notifications and reminders, Google Calendar synchronization with OAuth 2.0, and security and observability hardening.

---

## 1. System Architecture

```
                  ┌──────────────────────┐
                  │ Next.js 15 Frontend  │
                  │     (App Router)     │
                  └──────────┬───────────┘
                             │ HttpOnly Session Cookie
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

## 2. Core Technical Guarantees

1. **PostgreSQL Concurrency Invariant:** Partial unique index `Appointment_active_doctor_start_unique` on `(doctorId, startsAt)` for `CONFIRMED`/`COMPLETED` visits guarantees zero double-bookings under simultaneous race conditions (1 success, 9 conflicts, 1 active DB record).
2. **Complete Failure Isolation:** Booking transactions succeed independently of external AI, email, or Google Calendar API availability.
3. **Medical Privacy Boundary:** Normal notification emails and Google Calendar events contain strictly logistical metadata (Doctor name, time, reference ID). Patient symptoms, diagnoses, and AI summaries are strictly excluded.
4. **Offline Demonstrability:** Mock providers are enabled by default (`AI_PROVIDER=mock`, `EMAIL_PROVIDER=mock`, `CALENDAR_PROVIDER=mock`) allowing full local evaluation without external API keys.

---

## 3. Seed Accounts & Credentials

Default seed credentials generated via `npm run db:seed`:

| Role | Email | Password | Scope & Permissions |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@caresync.test` | `AdminPass123!` (or `SEED_DEMO_PASSWORD`) | Doctor creation, working hours, leave schedules |
| **Doctor** | `doctor@caresync.test` | `DoctorPass123!` (or `SEED_DEMO_PASSWORD`) | Consultations, schedule, AI context, Google Calendar |
| **Doctor** | `doctor2@caresync.test` | `DoctorPass123!` (or `SEED_DEMO_PASSWORD`) | Pediatrics consultations, schedule management |
| **Patient** | `patient@caresync.test` | `PatientPass123!` (or `SEED_DEMO_PASSWORD`) | Discovery, slot holding, booking, cancellations |

---

## 4. Quickstart Guide (Clean Clone Setup)

### Prerequisites
- Node.js 24.x & npm 11.x
- Docker Engine with Docker Compose v2

### Step-by-Step Local Setup

1. **Clone and Install:**
   ```bash
   git clone <repository-url>
   cd CareSync-AI
   npm install
   ```

2. **Environment Configuration:**
   ```bash
   cp .env.example .env
   cp .env.example backend/.env
   ```

3. **Start Infrastructure & Seed Database:**
   ```bash
   docker compose up -d
   npm run prisma:generate
   npm run db:migrate
   npm run db:seed
   ```

4. **Launch Application Services:**
   In three separate terminals:
   ```bash
   npm run dev:backend   # Express API on http://localhost:4000
   npm run dev:worker    # BullMQ Worker for AI, Notifications & Calendar
   npm run dev:frontend  # Next.js App on http://localhost:3000
   ```

5. **Access Application:**
   - Frontend: [http://localhost:3000](http://localhost:3000)
   - API Liveness: [http://localhost:4000/health](http://localhost:4000/health)
   - API Readiness: [http://localhost:4000/health/ready](http://localhost:4000/health/ready)

---

## 5. Automated Verification & Testing

Run the full end-to-end test and validation suite:

```bash
# 1. Run integration, security, and concurrency tests
npm test --workspace=backend

# 2. Run worker AI, notification, and calendar unit tests
npm test --workspace=worker

# 3. Typecheck all workspaces (Frontend, Backend, Worker)
npm run typecheck

# 4. Production build across all workspaces
npm run build
```

---

## 6. Technical Documentation Index

- [Threat Model & Security Controls](./docs/threat-model.md)
- [Operations & Observability Guide](./docs/operations.md)
- [Company & Faculty Technical Review Audit](./docs/company-review.md)
- [Google Calendar & OAuth 2.0 Specification](./docs/google-calendar.md)
- [Asynchronous Notifications & Reminders](./docs/notifications.md)
- [API Specification](./docs/api.md)
- [Security & Risk Analysis](./docs/security.md)
- [Testing & Verification](./docs/testing.md)
- [Demonstration Script](./docs/demo-script.md)
- [Deployment Guide](./docs/deployment.md)

---

## 7. Educational Notice & Limitations

*CareSync AI is an educational demonstration platform. It is not HIPAA compliant, does not claim autonomous medical decision-making authority, and does not provide production medical advice.*
