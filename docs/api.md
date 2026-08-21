# API overview

Phase 1 exposes only unauthenticated local health endpoints:

- `GET /health` returns API process status.
- `GET /health/db` checks PostgreSQL through Prisma.
- `GET /health/redis` checks Redis.

Phase 2 will add authenticated patient, doctor, and admin endpoints with Zod validation, ownership enforcement, audit logging, idempotent appointment confirmation, and provider jobs.
