# Database foundation

PostgreSQL 16 is supplied locally by `docker compose up -d`; Neon is not required. Use `npm run db:migrate` to deploy the checked-in migration and `npm run db:seed` for the repeatable development dataset. The seed creates one ADMIN, one DOCTOR, two PATIENT users, five weekday working-hour rows, and one fixed future leave date (2027-01-15) for the doctor.

Prisma models: `User`, `DoctorProfile`, `WorkingHour`, `LeaveDay`, `Appointment`, `CalendarIntegration`, `JobLog`, and `AuditLog`. UUID primary keys and relationship/index definitions are in `backend/prisma/schema.prisma`.

`Appointment_active_doctor_start_unique` is a PostgreSQL partial unique index created in the initial SQL migration. It allows only one active (`CONFIRMED` or `COMPLETED`) appointment for a doctor and exact start instant. Cancellation statuses no longer occupy the slot. Prisma cannot represent this partial unique index, so it is intentionally SQL-backed.

Appointment confirmation will use a transaction for local writes only. It must never include AI, email, or Google Calendar calls. Async work gets a persisted `JobLog` after the transaction.
