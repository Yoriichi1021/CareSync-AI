# Security and failure analysis

CareSync is a learning project and does **not** claim HIPAA compliance. Planned auth uses bcrypt password hashing, short-lived HttpOnly secure cookies, server-side RBAC, input validation, rate limits, CORS allow-listing, audit events, and secrets only in environment/secret stores.

`.env`, `node_modules`, and generated build directories are ignored by Git. `.env.example` intentionally contains only local-development placeholders, including the Docker PostgreSQL password; it is not a production secret. `SEED_DEMO_PASSWORD` must be set only in ignored local `.env` files and is never committed. PostgreSQL and Redis ports are exposed only for local development and should not be publicly exposed in deployment.

| Scenario | Prevention | Detection/recovery | Limitation |
|---|---|---|---|
| Double booking / simultaneous confirms | PostgreSQL partial unique index + transaction | conflict response and audit | exact start times only in Phase 1 |
| Redis hold expiry/unavailability | short TTL; DB remains authority | revalidate at confirm; return retryable error | holds are convenience only |
| PostgreSQL outage | no fallback booking store | `/health/db`, fail request safely | appointments unavailable |
| Replay/double submit | idempotency key planned; DB invariant | duplicate conflict/job IDs | full endpoint is Phase 2 |
| Cross-patient/doctor access | ownership checks + RBAC | audit forbidden attempts | requires endpoint implementation |
| Patient admin access | server role middleware | audit and 403 | frontend guards are not security |
| Brute-force login | rate limiting and generic errors | monitor failed logins | distributed limiter needed |
| Invalid input | Zod schemas and body limit | validation 400 logs | clinical validation is not diagnosis |
| OAuth CSRF/state | signed state, expiry, redirect allow-list | reject mismatch; audit | Phase 2 integration |
| Stolen calendar credentials | server-side encrypted tokens, refresh/revoke | provider errors and reconnection | encryption key management required |
| Prompt injection | untrusted text delimited from instructions | schema validation and job failure | model behavior can vary |
| Hallucinated/malformed AI | constrained output validation, doctor review | retry/log failure; do not block care | AI is not medical advice |
| Email/calendar outage | jobs after commit with retries | `JobLog`, retry policy | eventual rather than immediate delivery |
| Worker crash/duplicate jobs | BullMQ retries and stable job IDs | job logs, restart worker | exactly-once external delivery is difficult |
| Medication duplicates | persisted delivery keys planned | reconciliation/audit | reminder model is Phase 2 |
| Secrets committed | `.gitignore`, `.env.example`, pre-commit scanning | CI secret scan/revoke | history exposure requires rotation |
| Privileged DB tampering | least privilege/backups/audit | DB audit and anomaly review | basic audit table is not tamper-proof |

Phase 1 implements the database invariant, health isolation, body-size limit, Helmet, CORS allow-list, and environment validation. Other controls are documented implementation gates for the endpoints they protect.
