# CareSync AI Operations & Observability Guide

This guide details operational runbooks, health check contracts, failure recovery workflows, structured logging, and graceful shutdown procedures for CareSync AI.

---

## 1. Health & Readiness Monitoring

CareSync AI provides liveness and readiness probes suitable for Docker Compose and Kubernetes deployments:

### Liveness Probe (`GET /health`)
- **Purpose:** Verifies that the Express API process is running and accepting HTTP traffic.
- **Response:** `200 OK`
  ```json
  {
    "status": "ok",
    "service": "caresync-api",
    "timestamp": "2026-08-21T22:45:00.000Z"
  }
  ```

### Readiness Probe (`GET /health/ready`)
- **Purpose:** Verifies live connectivity to both PostgreSQL and Redis.
- **Healthy Response (`200 OK`):**
  ```json
  {
    "status": "ok",
    "service": "caresync-api",
    "dependencies": {
      "database": "connected",
      "redis": "connected"
    },
    "timestamp": "2026-08-21T22:45:00.000Z"
  }
  ```
- **Degraded Response (`503 Service Unavailable`):**
  ```json
  {
    "status": "degraded",
    "service": "caresync-api",
    "dependencies": {
      "database": "connected",
      "redis": "disconnected"
    },
    "timestamp": "2026-08-21T22:45:00.000Z"
  }
  ```

### Dedicated Dependency Probes
- `GET /health/db` - Verifies PostgreSQL (`SELECT 1`). Returns `200` or `503`.
- `GET /health/redis` - Verifies Redis (`PING`). Returns `200` or `503`.

---

## 2. Structured Logging & Request Correlation

All API requests pass through the `requestLogger` middleware, which:
1. Generates or preserves a correlation ID (`X-Request-Id`).
2. Attaches the ID to request and response headers.
3. Outputs structured JSON log records:

```json
{
  "timestamp": "2026-08-21T22:45:00.123Z",
  "level": "INFO",
  "requestId": "852fc2d9-cf5c-477b-acf6-4d7a148a8f71",
  "method": "POST",
  "path": "/api/appointments",
  "statusCode": 201,
  "durationMs": 15,
  "ip": "127.0.0.1"
}
```

### Log Sanitization Policy
The following fields are strictly **prohibited** from application logs:
- User passwords and password hashes
- JWT tokens and session cookies
- Google OAuth access and refresh tokens
- API keys (`OPENAI_API_KEY`, `RESEND_API_KEY`, `JWT_SECRET`)
- Raw patient symptoms and confidential medical notes

---

## 3. Worker Architecture & Failure Handling

The background worker manages three independent BullMQ queues on Redis:
1. `ai-clinical-context`: Asynchronous AI intake summary generation.
2. `caresync-notifications`: Asynchronous confirmation, cancellation, and reminder email dispatch.
3. `caresync-calendar`: Asynchronous Google Calendar event creation and cancellation sync.

### Retry & Exponential Backoff Policy
- **Attempts:** 3 attempts per job.
- **Backoff:** Exponential backoff starting at 1000ms (`1s`, `2s`, `4s`).
- **Dead-Letter State:** After 3 failed attempts, job status transitions to `FAILED` in `JobLog`, preserving auditability without crashing the worker.

### Failure Isolation Invariant
- **Core Principle:** External API failures (OpenAI, Resend, Google) **NEVER** abort or roll back a confirmed appointment. The booking remains active and valid in PostgreSQL.

---

## 4. Graceful Shutdown Procedures

On receiving `SIGINT` or `SIGTERM`:

### API Server (`backend/src/server.ts`)
1. Stops accepting new HTTP connections.
2. Waits for in-flight HTTP requests to complete.
3. Closes BullMQ queue handles (`aiQueue`, `notificationQueue`, `calendarQueue`).
4. Closes Redis and PostgreSQL connections.
5. Exits with code `0` (or forces exit after a 10s timeout).

### Background Worker (`worker/worker.ts`)
1. Stops polling for new queue jobs.
2. Completes currently processing jobs.
3. Closes `Worker` instances (`aiWorker`, `notificationWorker`, `calendarWorker`).
4. Closes Redis connection and Prisma client.
5. Exits cleanly with code `0`.
