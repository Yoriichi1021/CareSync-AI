# Phase 4 Local Demonstration Script

## 1. Prerequisites
Ensure Docker is running:
```bash
docker compose up -d
npm run prisma:generate && npm run db:migrate && npm run db:seed
```

## 2. Start Services
In separate terminals:
- `npm run dev:backend`
- `npm run dev:worker`
- `npm run dev:frontend`

## 3. Patient Booking, AI Intake & Notification Flow
1. Open `http://localhost:3000`.
2. Register a new patient account or log in with an existing account.
3. Search for a doctor and select an available consultation date/slot.
4. Click a slot to acquire an atomic Redis hold (starts live 5-minute countdown).
5. Enter symptoms and click **Confirm Appointment**.
6. The appointment is immediately confirmed (HTTP 201).
7. In the worker terminal, observe:
   - AI worker processes clinical context intake.
   - Notification worker delivers **APPOINTMENT_CONFIRMED** email.
   - Notification worker schedules **APPOINTMENT_REMINDER** for the appointment.

## 4. Doctor Clinical Review & Google Calendar Sync Flow
1. Log in as doctor (`doctor@caresync.test` / `DoctorPass123!`).
2. Switch to the **"Calendar Sync"** tab.
3. Click **"Connect Mock Calendar"** (or "Connect Real Google Calendar" if credentials are provided).
4. Observe the status transitions to **"Connected (mock)"**.
5. Book a new appointment as a patient.
6. In the worker terminal, observe the `caresync-calendar` worker creating the calendar event (`mock-cal-event-<id>`).
7. In the Doctor Portal appointment details modal, observe **"Calendar Sync: Synced"** with the external event ID.
8. Cancel the appointment.
9. In the worker terminal, observe the calendar worker deleting / cancelling the external calendar event.
10. Click **"Disconnect Calendar"** to clear stored tokens. Local CareSync appointments remain preserved.

## 5. Cancellation & Cancelled Reminder Safety Flow
1. Cancel an appointment from the patient portal or doctor dashboard.
2. In the worker terminal, observe the **APPOINTMENT_CANCELLED** notification dispatched.
3. When the reminder job is evaluated, observe that the worker skips the reminder because the appointment is cancelled.

## 6. Automated Verification
Run the end-to-end integration and concurrency suite:
```bash
npm test --workspace=backend
npm test --workspace=worker
npm run typecheck
npm run build
```
