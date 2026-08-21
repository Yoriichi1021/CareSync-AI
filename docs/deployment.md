# Deployment and local infrastructure

`docker-compose.yml` runs PostgreSQL 16 and Redis 7 with named persistent volumes and health checks. A fresh clone requires no Neon account, manually installed PostgreSQL, Redis instance, or database creation. For local development only, PostgreSQL is exposed on `localhost:5432` and Redis on `localhost:6379`; the compose password is a development credential and must never be reused in production.

Local commands: `docker compose up -d`, `npm run prisma:generate`, `npm run db:migrate`, `npm run db:seed`, then `npm run dev:backend`, `npm run dev:frontend`, and `npm run dev:worker` in separate terminals. Stop local services with `docker compose down` (volumes remain unless explicitly removed).

For production, use managed PostgreSQL/Redis equivalents, secrets from a secret manager, TLS at the reverse proxy, a separate API/worker process, durable backups, migration deployment before application rollout, and provider credentials only on servers. Set `FRONTEND_URL` to the deployed HTTPS origin.

Real integrations are optional. OpenAI, Resend, and Google OAuth credentials remain unset in default mock mode. Calendar token encryption/key management and OAuth callback implementation are Phase 2 work.
