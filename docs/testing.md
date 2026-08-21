# Automated testing

`npm test --workspace=backend` runs the Phase 2 integration suite against the local Docker PostgreSQL and Redis services. It resets appointments and Redis holds, but preserves seeded users.

Coverage includes registration, duplicate registration, login failure/success, logout, session access, role rejection, admin doctor creation, slots, hold ownership, forced Redis expiry, symptom/booking flow, idempotent retry, patient isolation, doctor access, cancellation/rebooking, and the ten-request concurrent booking test.

The concurrency test sends ten real HTTP requests concurrently to `POST /api/appointments` for the same held doctor/time, with distinct idempotency keys. It asserts one success, conflict responses for the rest, and directly queries PostgreSQL for exactly one active appointment.
