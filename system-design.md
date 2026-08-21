# CareSync AI system design

## Durable booking path

Patient → temporary Redis hold (TTL) → symptoms → API revalidation → PostgreSQL transaction + partial unique appointment index → commit → BullMQ jobs for pre-visit AI, booking email, and calendar sync.

Redis is never the final booking database. External calls never run inside the appointment transaction. Calendar failure cannot roll back a confirmed appointment.

## Provider boundaries

AI, email, and calendar providers have mock-first modules. Real implementations will be selected by environment and will validate input/output. AI receives symptoms as untrusted data, emits validated structured output, labels non-diagnostic content, and cannot invent medications.

## Phase 1 boundary

Schema, migrations, seed data, process health, worker bootstrapping, and local infrastructure are complete. Auth, scheduling APIs, OAuth, and production job processors are intentionally Phase 2.
