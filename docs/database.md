# Database and booking invariant

PostgreSQL 16 is local through Docker Compose; Neon is not required. Prisma migrations create the durable schema.

`Appointment_active_doctor_start_unique` is a PostgreSQL partial unique index on `(doctorId, startsAt)` where status is `CONFIRMED` or `COMPLETED`. It is the final double-booking guarantee: a cancelled appointment no longer blocks that slot. Prisma's schema cannot express the partial predicate, so it is maintained in SQL migration.

Confirmation uses an interactive PostgreSQL transaction: validate the caller-owned Redis hold, doctor, working hours, leave day, exact slot boundary, and durable availability; then create the appointment. PostgreSQL converts a race into a uniqueness conflict, which the API returns as `409 SLOT_UNAVAILABLE`. Redis hold deletion and audit logging occur only after a successful commit.

The nullable `(patientId, idempotencyKey)` unique constraint makes a repeated confirmation return the original appointment. Reusing that key for a different request returns `409 IDEMPOTENCY_CONFLICT`.
