# Automated Testing & Verification

`npm test --workspace=backend` runs the Phase 2 integration suite against the local Docker PostgreSQL and Redis services. It resets appointments and Redis holds, preserving seeded users.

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

6. **Data Isolation & Cancellation**:
   - Patient data isolation: Patient A receives HTTP 403 when accessing Patient B's appointment.
   - Doctor data isolation: Assigned doctor receives HTTP 200; unassigned doctor receives HTTP 403.
   - Patient cancellation releases slot: cancelled appointment allows immediate new hold and re-booking.

7. **Real 10-Request Concurrency Test**:
   - 10 simultaneous HTTP requests (`Promise.all`) attempt to confirm an appointment for the exact same doctor and slot timestamp.
   - **Result**: Exactly 1 request succeeds (HTTP 201).
   - **Conflicts**: 9 concurrent requests are rejected (HTTP 409).
   - **PostgreSQL Database Invariant**: Direct database query asserts `count = 1` active (`CONFIRMED`/`COMPLETED`) appointment for that slot, guaranteed by the partial unique index `Appointment_active_doctor_start_unique`.

## Running the Suite

Ensure local Docker PostgreSQL and Redis are running:
```bash
docker compose up -d
npm test --workspace=backend
npm run typecheck
npm run build
```
