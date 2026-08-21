ALTER TABLE "Appointment" ADD COLUMN "idempotencyKey" TEXT;
CREATE UNIQUE INDEX "Appointment_patientId_idempotencyKey_key" ON "Appointment" ("patientId", "idempotencyKey");
