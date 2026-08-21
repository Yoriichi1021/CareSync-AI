# Phase 3 Local Demonstration Script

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

## 3. Patient Booking & AI Intake Flow
1. Open `http://localhost:3000`.
2. Register a new patient account or log in with an existing account.
3. Search for a doctor and select an available consultation date/slot.
4. Click a slot to acquire an atomic Redis hold (starts live 5-minute countdown).
5. Enter symptoms (e.g., *"Experiencing persistent migraine and nausea since 2 days"*) and click Confirm Appointment.
6. The appointment is immediately confirmed (HTTP 201) and enters state `AI Processing...`.
7. The worker processes the job asynchronously in the background and updates the status to `AI Ready`.

## 4. Doctor Clinical Context Review Flow
1. Log in as doctor (`doctor@caresync.test`).
2. Open the consultation from the dashboard.
3. Review the **"AI-Generated Clinical Context"** section: Intake Summary, Reported Symptoms, Urgency Assessment, and Suggested Questions for Clinician Review.
4. Observe the Clinical Notice reminder that the clinician retains sole diagnostic authority.

## 5. Automated Verification
Run the end-to-end integration and concurrency suite:
```bash
npm test --workspace=backend
npm test --workspace=worker
```
